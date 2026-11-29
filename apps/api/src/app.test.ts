import { createPrivateKey, randomUUID, sign as signMessage } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { Keypair } from "@solana/web3.js";
import { createApp } from "./app.js";
import {
  type ContractAllocation,
  RepositoryError,
  type Dispute,
  type EvidenceInput,
  type TrustPayRepository,
  type TransactionConfirmation
} from "./repository.js";
import type { SignatureVerifier, VerificationExpectation, VerificationResult } from "./solana.js";
import type { Contract, ContractStatus } from "@trustpay/shared";

const buyerKeypair = Keypair.generate();
const sellerKeypair = Keypair.generate();
const buyer = buyerKeypair.publicKey.toBase58();
const seller = sellerKeypair.publicKey.toBase58();
const mint = Keypair.generate().publicKey.toBase58();
const arbiter = Keypair.generate().publicKey.toBase58();
const programId = Keypair.generate().publicKey.toBase58();
const tokenProgram = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const signature = "1".repeat(64);

class MemoryRepository implements TrustPayRepository {
  contracts = new Map<string, Contract>();
  chains = new Map<string, string>();
  acceptances = new Map<string, Set<string>>();
  acceptanceSignatures = new Map<string, Map<string, string>>();
  completions = new Set<string>();
  confirmations = new Map<string, TransactionConfirmation & { contractId: string }>();
  disputes = new Map<string, Dispute>();
  allocations = new Map<string, ContractAllocation>();
  evidence = new Map<string, Array<Record<string, unknown>>>();
  events = new Map<string, Array<Record<string, unknown>>>();
  challenges = new Map<string, { wallet: string; message: string; expiresAt: Date; consumed: boolean }>();
  sessions = new Map<string, string>();
  escrowPdas = new Map<string, string>();
  idempotency = new Map<string, { requestHash: string; status: number; body: unknown }>();

  async ping() {}
  async close() {}

  async createContract(input: Parameters<TrustPayRepository["createContract"]>[0], wallet: string, id: string, chainId: string) {
    const now = new Date().toISOString();
    const contract = {
      id,
      creatorId: wallet,
      buyerWallet: input.buyerWallet,
      sellerWallet: input.sellerWallet,
      title: input.title,
      description: input.description,
      amountMinor: input.amountMinor,
      tokenMint: input.tokenMint,
      network: "devnet",
      dueAt: input.dueAt,
      acceptanceCriteria: input.acceptanceCriteria,
      version: 1,
      status: "DRAFT",
      escrowPda: null,
      txSignatures: [],
      createdAt: now,
      updatedAt: now
    } as unknown as Contract & {
      termsHash: string;
      reviewPeriodSecs: number;
      disputeTimeoutSecs: number;
    };
    Object.assign(contract, {
      termsHash: `sha256:${"a".repeat(64)}`,
      reviewPeriodSecs: 604800,
      disputeTimeoutSecs: 604800
    });
    this.contracts.set(id, contract);
    this.chains.set(id, chainId);
    this.acceptances.set(id, new Set());
    this.acceptanceSignatures.set(id, new Map());
    this.evidence.set(id, []);
    this.events.set(id, []);
    return contract;
  }

  async listContracts(wallet: string) {
    return [...this.contracts.values()].filter(contract =>
      [contract.creatorId, contract.buyerWallet, contract.sellerWallet].includes(wallet)
    );
  }

  async getContract(id: string) {
    return this.contracts.get(id);
  }

  async getChainContractId(id: string) {
    return this.chains.get(id);
  }

  async getContractEvents(id: string) {
    return this.events.get(id) ?? [];
  }

  async listEvidence(id: string, disputeId?: string) {
    return (this.evidence.get(id) ?? []).filter(item =>
      disputeId === undefined ? !("disputeId" in item) : item.disputeId === disputeId
    );
  }

  async setEscrowPda(id: string, pda: string) {
    const contract = this.contracts.get(id)!;
    if (contract.escrowPda && contract.escrowPda !== pda) {
      throw new RepositoryError("CONFLICT", "PDA conflict");
    }
    contract.escrowPda = pda;
    this.escrowPdas.set(id, pda);
  }

  async acceptContract(
    id: string,
    wallet: string,
    acceptedVersion: number,
    termsHash: string,
    signature: string
  ) {
    const contract = this.party(id, wallet);
    if (acceptedVersion !== contract.version || termsHash !== (contract as Contract & { termsHash?: string }).termsHash) {
      throw new RepositoryError("CONFLICT", "Terms mismatch");
    }
    if (contract.status !== "DRAFT" && contract.status !== "PENDING_ACCEPTANCE") {
      throw new RepositoryError("INVALID_STATE", "Invalid status");
    }
    const accepted = this.acceptances.get(id)!;
    accepted.add(wallet);
    this.acceptanceSignatures.get(id)!.set(wallet, signature);
    contract.status = accepted.size === 2 ? "ACCEPTED" : "PENDING_ACCEPTANCE";
    return contract;
  }

  async addDeliveryEvidence(id: string, wallet: string, evidence: EvidenceInput) {
    const contract = this.party(id, wallet);
    if (wallet !== contract.sellerWallet) throw new RepositoryError("FORBIDDEN", "Only seller");
    if (contract.status !== "FUNDED" && contract.status !== "IN_PROGRESS") {
      throw new RepositoryError("INVALID_STATE", "Invalid status");
    }
    const evidenceId = randomUUID();
    this.evidence.get(id)!.push({ id: evidenceId, ...evidence });
    contract.status = "DELIVERED";
    return { contract, evidenceId };
  }

  async confirmCompletion(id: string, wallet: string) {
    const contract = this.party(id, wallet);
    if (wallet !== contract.buyerWallet) throw new RepositoryError("FORBIDDEN", "Only buyer");
    if (contract.status !== "DELIVERED" || !this.hasOperation(id, "deliver")) {
      throw new RepositoryError("INVALID_STATE", "Delivery not confirmed");
    }
    this.completions.add(id);
    return contract;
  }

  async openDispute(id: string, wallet: string, reason: string, assignedArbitrator?: string) {
    const contract = this.party(id, wallet);
    if (!["FUNDED", "IN_PROGRESS", "DELIVERED"].includes(contract.status)) {
      throw new RepositoryError("INVALID_STATE", "Invalid status");
    }
    contract.status = "DISPUTED";
    const dispute: Dispute = {
      id: randomUUID(),
      contractId: id,
      openedBy: wallet,
      reason,
      status: "OPEN",
      assignedArbitrator: assignedArbitrator ?? null,
      decision: null,
      decidedAt: null,
      buyerAmountMinor: null,
      sellerAmountMinor: null
    };
    this.disputes.set(dispute.id, dispute);
    return dispute;
  }

  async getDisputeForContract(id: string) {
    return [...this.disputes.values()].find(dispute => dispute.contractId === id);
  }

  async getDispute(id: string) {
    return this.disputes.get(id);
  }

  async addDisputeEvidence(id: string, wallet: string, evidence: EvidenceInput) {
    const dispute = this.disputes.get(id);
    if (!dispute) throw new RepositoryError("NOT_FOUND", "Missing dispute");
    this.party(dispute.contractId, wallet);
    if (dispute.status !== "OPEN") throw new RepositoryError("INVALID_STATE", "Closed");
    const item = { id: randomUUID(), disputeId: id, submittedBy: wallet, ...evidence };
    this.evidence.get(dispute.contractId)!.push(item);
    return item;
  }

  async decideDispute(
    id: string,
    wallet: string,
    decision: "release" | "refund" | "partial",
    allocation?: { buyerAmountMinor: string; sellerAmountMinor: string }
  ) {
    const dispute = this.disputes.get(id);
    if (!dispute) throw new RepositoryError("NOT_FOUND", "Missing dispute");
    if (dispute.assignedArbitrator !== wallet) throw new RepositoryError("FORBIDDEN", "Not arbiter");
    if (dispute.status !== "OPEN") throw new RepositoryError("INVALID_STATE", "Already decided");
    dispute.status = "DECIDED";
    dispute.decision = decision;
    dispute.decidedAt = new Date().toISOString();
    const contract = this.contracts.get(dispute.contractId)!;
    const buyerAmountMinor = decision === "release" ? "0"
      : decision === "refund" ? contract.amountMinor
        : allocation!.buyerAmountMinor;
    const sellerAmountMinor = decision === "release" ? contract.amountMinor
      : decision === "refund" ? "0"
        : allocation!.sellerAmountMinor;
    dispute.buyerAmountMinor = buyerAmountMinor;
    dispute.sellerAmountMinor = sellerAmountMinor;
    this.allocations.set(contract.id, {
      contractId: contract.id,
      disputeId: dispute.id,
      source: "arbitrator",
      decision,
      buyerAmountMinor,
      sellerAmountMinor,
      confirmedOnChain: false,
      buyerClaimed: false,
      sellerClaimed: false
    });
    return dispute;
  }

  async getContractAllocation(id: string) {
    return this.allocations.get(id);
  }

  async getTransactionConfirmation(signature: string) {
    const confirmation = this.confirmations.get(signature);
    return confirmation
      ? { contractId: confirmation.contractId, operation: confirmation.operation }
      : undefined;
  }

  async getIdempotent(wallet: string, key: string) {
    return this.idempotency.get(`${wallet}:${key}`);
  }

  async saveIdempotent(
    wallet: string,
    key: string,
    response: { requestHash: string; status: number; body: unknown }
  ) {
    this.idempotency.set(`${wallet}:${key}`, response);
  }

  async confirmTransaction(id: string, wallet: string, confirmation: TransactionConfirmation) {
    const contract = this.contracts.get(id);
    if (!contract) throw new RepositoryError("NOT_FOUND", "Missing contract");
    if (confirmation.operation !== "decide") this.party(id, wallet);
    const existing = this.confirmations.get(confirmation.signature);
    if (existing) {
      if (existing.contractId !== id || existing.operation !== confirmation.operation) {
        throw new RepositoryError("CONFLICT", "Signature operation mismatch");
      }
      return contract;
    }
    if (confirmation.operation === "decide") {
      const dispute = await this.getDisputeForContract(id);
      if (dispute?.status !== "DECIDED" || dispute.assignedArbitrator !== wallet) {
        throw new RepositoryError("FORBIDDEN", "Only the assigned arbiter can confirm");
      }
    }
    if (confirmation.operation === "initialize" && contract.status === "ACCEPTED" && wallet === buyer) {
      // Initialization creates the on-chain account without changing the business state.
    } else if (confirmation.operation === "deposit" && contract.status === "ACCEPTED" && wallet === buyer) {
      contract.status = "FUNDED";
    } else if (confirmation.operation === "deliver" && wallet === seller
      && this.evidence.get(id)!.length > 0) {
      contract.status = "DELIVERED";
    } else if (confirmation.operation === "confirm_receipt"
      && contract.status === "DELIVERED" && wallet === buyer) {
      contract.status = "CONFIRMED";
    } else if (confirmation.operation === "open_dispute" && contract.status === "DISPUTED") {
      contract.status = "DISPUTED";
    } else if (confirmation.operation === "decide" && contract.status === "DISPUTED") {
      contract.status = "AWAITING_CLAIMS";
      const current = this.allocations.get(id)!;
      current.confirmedOnChain = true;
    } else if (confirmation.operation === "release"
      && contract.status === "CONFIRMED") {
      contract.status = "SETTLED";
    } else if (confirmation.operation === "claim"
      && (contract.status === "AWAITING_CLAIMS" || contract.status === "PARTIALLY_SETTLED")) {
      const allocation = this.allocations.get(id);
      if (!allocation?.confirmedOnChain) throw new RepositoryError("INVALID_STATE", "No confirmed allocation");
      if (wallet === buyer && allocation.buyerAmountMinor !== "0" && !allocation.buyerClaimed) {
        allocation.buyerClaimed = true;
      } else if (wallet === seller && allocation.sellerAmountMinor !== "0" && !allocation.sellerClaimed) {
        allocation.sellerClaimed = true;
      } else {
        throw new RepositoryError("INVALID_STATE", "No claimable allocation");
      }
      const buyerDone = allocation.buyerClaimed || allocation.buyerAmountMinor === "0";
      const sellerDone = allocation.sellerClaimed || allocation.sellerAmountMinor === "0";
      contract.status = buyerDone && sellerDone ? "SETTLED" : "PARTIALLY_SETTLED";
    } else if (confirmation.operation === "expire"
      && ["FUNDED", "DELIVERED", "DISPUTED"].includes(contract.status)) {
      this.allocations.set(id, {
        contractId: id,
        disputeId: null,
        source: contract.status === "DISPUTED" ? "expired_arbitrator" : "expired_unconfirmed",
        decision: null,
        buyerAmountMinor: contract.amountMinor,
        sellerAmountMinor: "0",
        confirmedOnChain: true,
        buyerClaimed: false,
        sellerClaimed: false
      });
      contract.status = "AWAITING_CLAIMS";
    } else if (confirmation.operation === "cancel" && contract.status === "ACCEPTED") {
      contract.status = "CANCELLED";
    } else {
      throw new RepositoryError("INVALID_STATE", "Invalid transition");
    }
    contract.txSignatures.push(confirmation.signature);
    this.confirmations.set(confirmation.signature, { ...confirmation, contractId: id });
    return contract;
  }

  async createAuthChallenge(wallet: string, message: string, expiresAt: Date) {
    const nonce = randomUUID();
    this.challenges.set(nonce, { wallet, message, expiresAt, consumed: false });
    return nonce;
  }

  async setAuthChallengeMessage(nonce: string, message: string) {
    this.challenges.get(nonce)!.message = message;
  }

  async getAuthChallenge(nonce: string, wallet: string) {
    const challenge = this.challenges.get(nonce);
    if (!challenge || challenge.wallet !== wallet || challenge.consumed) return undefined;
    return { message: challenge.message, expiresAt: challenge.expiresAt };
  }

  async consumeAuthChallenge(nonce: string, wallet: string, now: Date) {
    const challenge = this.challenges.get(nonce);
    if (!challenge || challenge.wallet !== wallet || challenge.consumed
      || challenge.expiresAt <= now) return undefined;
    challenge.consumed = true;
    return challenge.message;
  }

  async createSession(wallet: string, tokenHash: Buffer, expiresAt: Date) {
    this.sessions.set(tokenHash.toString("hex"), wallet);
  }

  async resolveSession(tokenHash: Buffer) {
    return this.sessions.get(tokenHash.toString("hex"));
  }

  async revokeSession(tokenHash: Buffer) {
    this.sessions.delete(tokenHash.toString("hex"));
  }

  private hasOperation(id: string, operation: string) {
    return [...this.confirmations.values()].some(item =>
      item.operation === operation && this.contracts.get(id)?.txSignatures.includes(item.signature)
    );
  }

  private party(id: string, wallet: string): Contract {
    const contract = this.contracts.get(id);
    if (!contract) throw new RepositoryError("NOT_FOUND", "Missing contract");
    if (![contract.creatorId, contract.buyerWallet, contract.sellerWallet].includes(wallet)) {
      throw new RepositoryError("FORBIDDEN", "Not party");
    }
    return contract;
  }
}

describe("TrustPay API", () => {
  function setup(configuredArbiter = arbiter) {
    const repository = new MemoryRepository();
    const sessions = new Map<string, string>([
      ["seller-token", seller],
      ["buyer-token", buyer],
      ["arbiter-token", arbiter],
      ["outsider-token", Keypair.generate().publicKey.toBase58()]
    ]);
    const auth = {
      async createChallenge(walletAddress: string) {
        return { nonce: "test-nonce", message: `wallet:${walletAddress}`, expiresAt: new Date(Date.now() + 60_000).toISOString() };
      },
      async verifyChallenge() {
        return { accessToken: "buyer-token", tokenType: "Bearer" as const, expiresAt: new Date(Date.now() + 60_000).toISOString() };
      },
      async authenticate(header?: string) {
        if (!header?.startsWith("Bearer ")) return undefined;
        return sessions.get(header.slice(7));
      },
      async revoke(header?: string) {
        if (header?.startsWith("Bearer ")) sessions.delete(header.slice(7));
      }
    };
    let verification: VerificationResult = { state: "confirmed" };
    const verifier: SignatureVerifier = {
      async tokenProgramForMint() {
        return { state: "valid", tokenProgram };
      },
      async verify(_signature: string, _expectation: VerificationExpectation) {
        return verification;
      }
    };
    const app = createApp({
      repository,
      auth,
      verifier,
      escrowProgramId: programId,
      arbiterWallet: configuredArbiter
    });
    return {
      app,
      repository,
      setVerification(value: VerificationResult) {
        verification = value;
      }
    };
  }

  function input() {
    return {
      title: "Audit technique",
      description: "Livrer les livrables décrits dans les conditions.",
      amountMinor: "1000000",
      tokenMint: mint,
      dueAt: "2026-12-15T18:00:00Z",
      acceptanceCriteria: "Livrables reçus, vérifiés et documentés.",
      buyerWallet: buyer,
      sellerWallet: seller
    };
  }

  function acceptanceSignature(
    keypair: Keypair,
    contractId: string,
    version: number,
    termsHash: string
  ) {
    const privateKey = createPrivateKey({
      key: Buffer.concat([
        Buffer.from("302e020100300506032b657004220420", "hex"),
        Buffer.from(keypair.secretKey.subarray(0, 32))
      ]),
      format: "der",
      type: "pkcs8"
    });
    const message = `TrustPay contract acceptance\nContract: ${contractId}\nVersion: ${version}\nTerms: ${termsHash}`;
    return signMessage(null, Buffer.from(message), privateKey).toString("base64");
  }

  async function createContract(app: ReturnType<typeof setup>["app"]) {
    return request(app)
      .post("/api/v1/contracts")
      .set("Authorization", "Bearer seller-token")
      .send(input())
      .expect(201);
  }

  async function createAcceptedContract(app: ReturnType<typeof setup>["app"]) {
    const created = await createContract(app);
    await request(app)
      .post(`/api/v1/contracts/${created.body.id}/accept`)
      .set("Authorization", "Bearer buyer-token")
      .send({
        acceptedVersion: 1,
        termsHash: created.body.termsHash,
        signature: acceptanceSignature(
          buyerKeypair,
          created.body.id,
          1,
          created.body.termsHash
        )
      })
      .expect(200);
    const accepted = await request(app)
      .post(`/api/v1/contracts/${created.body.id}/accept`)
      .set("Authorization", "Bearer seller-token")
      .send({
        acceptedVersion: 1,
        termsHash: created.body.termsHash,
        signature: acceptanceSignature(
          sellerKeypair,
          created.body.id,
          1,
          created.body.termsHash
        )
      })
      .expect(200);
    expect(accepted.body.status).toBe("ACCEPTED");
    return created.body;
  }

  it("requires a valid wallet signature for each contract acceptance", async () => {
    const { app, repository } = setup();
    const contract = await createContract(app);
    const path = `/api/v1/contracts/${contract.body.id}/accept`;
    const payload = {
      acceptedVersion: 1,
      termsHash: contract.body.termsHash
    };

    await request(app)
      .post(path)
      .set("Authorization", "Bearer buyer-token")
      .send(payload)
      .expect(400);

    await request(app)
      .post(path)
      .set("Authorization", "Bearer buyer-token")
      .send({ ...payload, signature: Buffer.alloc(64).toString("base64") })
      .expect(401);

    const validSignature = acceptanceSignature(
      buyerKeypair,
      contract.body.id,
      1,
      contract.body.termsHash
    );
    await request(app)
      .post(path)
      .set("Authorization", "Bearer buyer-token")
      .send({ ...payload, signature: validSignature })
      .expect(200);

    expect(repository.acceptanceSignatures.get(contract.body.id)?.get(buyer))
      .toBe(validSignature);
  });

  async function fund(app: ReturnType<typeof setup>["app"], id: string) {
    await request(app)
      .post(`/api/v1/contracts/${id}/funding-intent`)
      .set("Authorization", "Bearer buyer-token")
      .expect(200);
    return request(app)
      .post(`/api/v1/contracts/${id}/transactions/confirm`)
      .set("Authorization", "Bearer buyer-token")
      .send({ signature, operation: "deposit" })
      .expect(200);
  }

  it("requires a bearer session and rejects wallet spoofing", async () => {
    const { app } = setup();
    await request(app)
      .get("/api/v1/contracts")
      .set("x-user-wallet", seller)
      .expect(401);

    await request(app)
      .post("/api/v1/auth/challenge")
      .send({ walletAddress: buyer })
      .expect(201);
    await request(app)
      .post("/api/v1/auth/logout")
      .set("Authorization", "Bearer seller-token")
      .expect(204);
    await request(app)
      .get("/api/v1/contracts")
      .set("Authorization", "Bearer seller-token")
      .expect(401);

    await request(app)
      .get("/api/v1/contracts")
      .set("Authorization", "Bearer invalid-token")
      .set("x-user-wallet", seller)
      .expect(401);
  });

  it("limits authentication requests per process and time window", async () => {
    const { app } = setup();
    const attempts = await Promise.all(
      Array.from({ length: 11 }, () => request(app)
        .post("/api/v1/auth/challenge")
        .send({ walletAddress: buyer }))
    );

    expect(attempts.slice(0, 10).every(response => response.status === 201)).toBe(true);
    expect(attempts[10].status).toBe(429);
    expect(attempts[10].body.error.code).toBe("RATE_LIMITED");
  });

  it("replays only identical mutating requests with an Idempotency-Key", async () => {
    const { app } = setup();
    const headers = {
      Authorization: "Bearer seller-token",
      "Idempotency-Key": "create-contract-123"
    };
    const first = await request(app)
      .post("/api/v1/contracts")
      .set(headers)
      .send(input())
      .expect(201);
    const replay = await request(app)
      .post("/api/v1/contracts")
      .set(headers)
      .send(input())
      .expect(201);
    expect(replay.headers["idempotent-replayed"]).toBe("true");
    expect(replay.body.id).toBe(first.body.id);

    await request(app)
      .post("/api/v1/contracts")
      .set(headers)
      .send({ ...input(), title: "Autre contrat" })
      .expect(422);
  });

  it("rejects amounts outside the program u64 range without echoing submitted values", async () => {
    const { app } = setup();
    const response = await request(app)
      .post("/api/v1/contracts")
      .set("Authorization", "Bearer seller-token")
      .send({ ...input(), amountMinor: "18446744073709551616" })
      .expect(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(JSON.stringify(response.body)).not.toContain("18446744073709551616");
  });

  it("creates and accepts only for a party; returns deterministic funding accounts", async () => {
    const { app } = setup();
    await request(app)
      .post("/api/v1/contracts")
      .set("Authorization", "Bearer outsider-token")
      .send(input())
      .expect(403);

    const contract = await createAcceptedContract(app);
    const intent = await request(app)
      .post(`/api/v1/contracts/${contract.id}/funding-intent`)
      .set("Authorization", "Bearer buyer-token")
      .expect(200);
    expect(intent.body.contractIdBytes).toMatch(/^[a-f0-9]{64}$/);
    expect(intent.body.escrowPda).toBeTruthy();
    expect(intent.body.escrowTokenAccount).toBeTruthy();

    await request(app)
      .get(`/api/v1/contracts/${contract.id}`)
      .set("Authorization", "Bearer outsider-token")
      .expect(403);
  });

  it("rejects a funding intent when the configured arbiter is a contract party", async () => {
    const { app } = setup(buyer);
    const contract = await createAcceptedContract(app);
    const response = await request(app)
      .post(`/api/v1/contracts/${contract.id}/funding-intent`)
      .set("Authorization", "Bearer buyer-token")
      .expect(503);

    expect(response.body.error.code).toBe("ARBITER_NOT_CONFIGURED");
  });

  it("rejects financial operations submitted by the wrong party", async () => {
    const { app } = setup();
    const contract = await createAcceptedContract(app);
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/funding-intent`)
      .set("Authorization", "Bearer seller-token")
      .expect(403);
  });

  it("does not promote pending, failed, or unavailable transactions", async () => {
    const { app, setVerification } = setup();
    const contract = await createAcceptedContract(app);
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/funding-intent`)
      .set("Authorization", "Bearer buyer-token")
      .expect(200);
    setVerification({ state: "pending" });
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer buyer-token")
      .send({ signature, operation: "deposit" })
      .expect(202);

    setVerification({ state: "failed", reason: "Wrong instruction" });
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer buyer-token")
      .send({ signature, operation: "deposit" })
      .expect(422);

    setVerification({ state: "unavailable" });
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer buyer-token")
      .send({ signature, operation: "deposit" })
      .expect(503);

    const current = await request(app)
      .get(`/api/v1/contracts/${contract.id}`)
      .set("Authorization", "Bearer buyer-token")
      .expect(200);
    expect(current.body.status).toBe("ACCEPTED");
  });

  it("treats duplicate and concurrent submissions of one signature idempotently", async () => {
    const { app, repository, setVerification } = setup();
    const contract = await createAcceptedContract(app);
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/funding-intent`)
      .set("Authorization", "Bearer buyer-token")
      .expect(200);
    const confirm = () => request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer buyer-token")
      .send({ signature, operation: "deposit" });

    const [first, second] = await Promise.all([confirm(), confirm()]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.status).toBe("FUNDED");
    expect(second.body.status).toBe("FUNDED");
    expect(repository.confirmations.size).toBe(1);

    await confirm().expect(200);
    expect(repository.confirmations.size).toBe(1);
    expect(repository.contracts.get(contract.id)?.txSignatures).toEqual([signature]);

    setVerification({ state: "failed", reason: "Escrow has since advanced" });
    await confirm().expect(200);
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer buyer-token")
      .send({ signature, operation: "claim" })
      .expect(409);
  });

  it("requires on-chain delivery and receipt confirmation before release", async () => {
    const { app } = setup();
    const contract = await createAcceptedContract(app);
    await fund(app, contract.id);

    await request(app)
      .post(`/api/v1/contracts/${contract.id}/delivery`)
      .set("Authorization", "Bearer seller-token")
      .send({ type: "url", storageReference: "javascript:alert(1)" })
      .expect(400);

    await request(app)
      .post(`/api/v1/contracts/${contract.id}/delivery`)
      .set("Authorization", "Bearer seller-token")
      .send({
        type: "hash",
        storageReference: "ipfs://proof",
        contentHash: `sha256:${"a".repeat(64)}`
      })
      .expect(201);
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/confirm-completion`)
      .set("Authorization", "Bearer buyer-token")
      .expect(409);

    await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer seller-token")
      .send({ signature: "2".repeat(64), operation: "deliver" })
      .expect(200);
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/confirm-completion`)
      .set("Authorization", "Bearer buyer-token")
      .expect(200);
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer buyer-token")
      .send({ signature: "8".repeat(64), operation: "confirm_receipt" })
      .expect(200);
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/disputes`)
      .set("Authorization", "Bearer buyer-token")
      .send({ reason: "A dispute cannot be opened after receipt confirmation." })
      .expect(409);
    const released = await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer seller-token")
      .send({ signature: "3".repeat(64), operation: "release" })
      .expect(200);
    expect(released.body.status).toBe("SETTLED");
  });

  it("keeps dispute funds locked until the assigned arbiter decision is confirmed on-chain", async () => {
    const { app } = setup();
    const contract = await createAcceptedContract(app);
    await fund(app, contract.id);
    const dispute = await request(app)
      .post(`/api/v1/contracts/${contract.id}/disputes`)
      .set("Authorization", "Bearer buyer-token")
      .send({ reason: "Le livrable ne respecte pas les critères convenus." })
      .expect(201);
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer buyer-token")
      .send({ signature: "7".repeat(64), operation: "open_dispute" })
      .expect(200);

    await request(app)
      .post(`/api/v1/disputes/${dispute.body.id}/decision`)
      .set("Authorization", "Bearer seller-token")
      .send({ decision: "refund" })
      .expect(403);
    await request(app)
      .post(`/api/v1/disputes/${dispute.body.id}/decision`)
      .set("Authorization", "Bearer arbiter-token")
      .send({ decision: "refund" })
      .expect(200);

    await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer buyer-token")
      .send({ signature: "4".repeat(64), operation: "claim" })
      .expect(409);
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer arbiter-token")
      .send({ signature: "5".repeat(64), operation: "decide" })
      .expect(200);
    const claimed = await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer buyer-token")
      .send({ signature: "6".repeat(64), operation: "claim" })
      .expect(200);
    expect(claimed.body.status).toBe("SETTLED");
  });

  it("records partial allocations and permits each beneficiary to claim once", async () => {
    const { app } = setup();
    const contract = await createAcceptedContract(app);
    await fund(app, contract.id);
    const dispute = await request(app)
      .post(`/api/v1/contracts/${contract.id}/disputes`)
      .set("Authorization", "Bearer buyer-token")
      .send({ reason: "Le travail livré doit être réparti entre les deux parties." })
      .expect(201);
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer buyer-token")
      .send({ signature: "9".repeat(64), operation: "open_dispute" })
      .expect(200);

    await request(app)
      .post(`/api/v1/disputes/${dispute.body.id}/decision`)
      .set("Authorization", "Bearer arbiter-token")
      .send({ decision: "partial", buyerAmountMinor: "300000", sellerAmountMinor: "700000" })
      .expect(200);
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer arbiter-token")
      .send({ signature: "2".repeat(64), operation: "decide" })
      .expect(200);

    const sellerClaim = await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer seller-token")
      .send({ signature: "3".repeat(64), operation: "claim" })
      .expect(200);
    expect(sellerClaim.body.status).toBe("PARTIALLY_SETTLED");
    await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer seller-token")
      .send({ signature: "4".repeat(64), operation: "claim" })
      .expect(409);

    const buyerClaim = await request(app)
      .post(`/api/v1/contracts/${contract.id}/transactions/confirm`)
      .set("Authorization", "Bearer buyer-token")
      .send({ signature: "5".repeat(64), operation: "claim" })
      .expect(200);
    expect(buyerClaim.body.status).toBe("SETTLED");
  });
});
