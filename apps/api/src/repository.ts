import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { Contract, ContractStatus } from "@trustpay/shared";

export type CreateContractInput = {
  title: string;
  description: string;
  amountMinor: string;
  tokenMint: string;
  dueAt: string;
  acceptanceCriteria: string;
  buyerWallet: string;
  sellerWallet: string;
  reviewPeriodSecs?: number;
  disputeTimeoutSecs?: number;
  termsHash?: string;
};

export type EvidenceInput = {
  type: "url" | "hash" | "document";
  storageReference: string;
  contentHash?: string;
};

export type DisputeDecision = "release" | "refund" | "partial";
export type TransactionOperation =
  | "initialize"
  | "deposit"
  | "deliver"
  | "confirm_receipt"
  | "open_dispute"
  | "decide"
  | "expire"
  | "release"
  | "claim"
  | "cancel"
  | "close_escrow";

export type Dispute = {
  id: string;
  contractId: string;
  openedBy: string;
  reason: string;
  status: "OPEN" | "DECIDED" | "EXPIRED";
  assignedArbitrator: string | null;
  decision: DisputeDecision | null;
  decidedAt: string | null;
  buyerAmountMinor: string | null;
  sellerAmountMinor: string | null;
};

export type ContractAllocation = {
  contractId: string;
  disputeId: string | null;
  source: "arbitrator" | "expired_unconfirmed" | "expired_arbitrator";
  decision: DisputeDecision | null;
  buyerAmountMinor: string;
  sellerAmountMinor: string;
  confirmedOnChain: boolean;
  buyerClaimed: boolean;
  sellerClaimed: boolean;
};

export type RepositoryErrorCode =
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "INVALID_STATE"
  | "DUPLICATE"
  | "CONFLICT";

export class RepositoryError extends Error {
  constructor(readonly code: RepositoryErrorCode, message: string) {
    super(message);
    this.name = "RepositoryError";
  }
}

export type TransactionConfirmation = {
  signature: string;
  operation: TransactionOperation;
};

export type AuthChallenge = {
  message: string;
  expiresAt: Date;
};

export interface TrustPayRepository {
  ping(): Promise<void>;
  close(): Promise<void>;
  createContract(
    input: CreateContractInput,
    wallet: string,
    contractId: string,
    chainContractId: string
  ): Promise<Contract>;
  listContracts(wallet: string): Promise<Contract[]>;
  getContract(id: string): Promise<Contract | undefined>;
  getChainContractId(id: string): Promise<string | undefined>;
  getContractEvents(id: string): Promise<Array<Record<string, unknown>>>;
  listEvidence(
    contractId: string,
    disputeId?: string
  ): Promise<Array<Record<string, unknown>>>;
  setEscrowPda(id: string, pda: string): Promise<void>;
  acceptContract(
    id: string,
    wallet: string,
    acceptedVersion: number,
    termsHash: string,
    signature?: string
  ): Promise<Contract>;
  addDeliveryEvidence(
    id: string,
    wallet: string,
    evidence: EvidenceInput
  ): Promise<{ contract: Contract; evidenceId: string }>;
  confirmCompletion(id: string, wallet: string): Promise<Contract>;
  openDispute(
    id: string,
    wallet: string,
    reason: string,
    arbitrator: string | undefined
  ): Promise<Dispute>;
  getDisputeForContract(id: string): Promise<Dispute | undefined>;
  getDispute(id: string): Promise<Dispute | undefined>;
  addDisputeEvidence(
    disputeId: string,
    wallet: string,
    evidence: EvidenceInput
  ): Promise<Record<string, unknown>>;
  decideDispute(
    disputeId: string,
    arbitrator: string,
    decision: DisputeDecision,
    allocation?: { buyerAmountMinor: string; sellerAmountMinor: string }
  ): Promise<Dispute>;
  getTransactionConfirmation(
    signature: string
  ): Promise<{ contractId: string; operation: TransactionOperation } | undefined>;
  getContractAllocation(contractId: string): Promise<ContractAllocation | undefined>;
  confirmTransaction(
    id: string,
    wallet: string,
    confirmation: TransactionConfirmation
  ): Promise<Contract>;
  createAuthChallenge(wallet: string, message: string, expiresAt: Date): Promise<string>;
  setAuthChallengeMessage(nonce: string, message: string): Promise<void>;
  getAuthChallenge(nonce: string, wallet: string): Promise<AuthChallenge | undefined>;
  consumeAuthChallenge(nonce: string, wallet: string, now: Date): Promise<string | undefined>;
  createSession(wallet: string, tokenHash: Buffer, expiresAt: Date): Promise<void>;
  resolveSession(tokenHash: Buffer, now: Date): Promise<string | undefined>;
  revokeSession(tokenHash: Buffer): Promise<void>;
  getIdempotent(
    wallet: string,
    key: string
  ): Promise<{ requestHash: string; status: number; body: unknown } | undefined>;
  saveIdempotent(
    wallet: string,
    key: string,
    response: { requestHash: string; status: number; body: unknown }
  ): Promise<void>;
}

type ContractRow = {
  id: string;
  creator_wallet: string;
  buyer_wallet: string;
  seller_wallet: string;
  title: string;
  description: string;
  amount_minor: string;
  token_mint: string;
  due_at: Date | string;
  acceptance_criteria: string;
  version: number;
  status: ContractStatus;
  escrow_pda: string | null;
  chain_contract_id: string;
  terms_hash: string | null;
  review_period_secs: number;
  dispute_timeout_secs: number;
  created_at: Date | string;
  updated_at: Date | string;
};

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export type BackendContract = Contract & {
  termsHash: string | null;
  reviewPeriodSecs: number;
  disputeTimeoutSecs: number;
};

function mapContract(row: ContractRow, signatures: string[] = []): BackendContract {
  return {
    id: row.id,
    creatorId: row.creator_wallet,
    buyerWallet: row.buyer_wallet,
    sellerWallet: row.seller_wallet,
    title: row.title,
    description: row.description,
    amountMinor: row.amount_minor,
    tokenMint: row.token_mint,
    network: "devnet",
    dueAt: iso(row.due_at),
    acceptanceCriteria: row.acceptance_criteria,
    version: row.version,
    status: row.status,
    escrowPda: row.escrow_pda,
    txSignatures: signatures,
    termsHash: row.terms_hash,
    reviewPeriodSecs: row.review_period_secs ?? 604800,
    disputeTimeoutSecs: row.dispute_timeout_secs ?? 604800,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

function mapDispute(row: Record<string, unknown>): Dispute {
  return {
    id: String(row.id),
    contractId: String(row.contract_id),
    openedBy: String(row.opened_by),
    reason: String(row.reason),
    status: row.status as Dispute["status"],
    assignedArbitrator: row.assigned_arbitrator
      ? String(row.assigned_arbitrator)
      : null,
    decision: row.decision as DisputeDecision | null,
    decidedAt: row.decided_at ? iso(row.decided_at as Date | string) : null,
    buyerAmountMinor: row.buyer_amount_minor == null
      ? null
      : String(row.buyer_amount_minor),
    sellerAmountMinor: row.seller_amount_minor == null
      ? null
      : String(row.seller_amount_minor)
  };
}

export class PostgresRepository implements TrustPayRepository {
  constructor(private readonly pool: Pool) {}

  async ping(): Promise<void> {
    await this.pool.query("SELECT 1");
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async createContract(
    input: CreateContractInput,
    wallet: string,
    contractId: string,
    chainContractId: string
  ): Promise<Contract> {
    return this.withTransaction(async client => {
      await client.query(
        `INSERT INTO users (id, display_name, wallet_address)
         VALUES ($1, $2, $3)
         ON CONFLICT (wallet_address) DO NOTHING`,
        [randomUUID(), wallet, wallet]
      );
      const { rows } = await client.query<ContractRow>(
        `INSERT INTO contracts (
           id, creator_wallet, buyer_wallet, seller_wallet, title, description,
           amount_minor, token_mint, due_at, acceptance_criteria, chain_contract_id,
           review_period_secs, dispute_timeout_secs, terms_hash, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'DRAFT')
         RETURNING *`,
        [
          contractId,
          wallet,
          input.buyerWallet,
          input.sellerWallet,
          input.title,
          input.description,
          input.amountMinor,
          input.tokenMint,
          input.dueAt,
          input.acceptanceCriteria,
          chainContractId,
          input.reviewPeriodSecs ?? 604800,
          input.disputeTimeoutSecs ?? 604800,
          input.termsHash
        ]
      );
      const contract = mapContract(rows[0]);
      await this.addEvent(client, contract.id, wallet, "CONTRACT_CREATED", {
        version: contract.version
      });
      return contract;
    });
  }

  async listContracts(wallet: string): Promise<Contract[]> {
    const { rows } = await this.pool.query<ContractRow>(
      `SELECT * FROM contracts
       WHERE creator_wallet = $1 OR buyer_wallet = $1 OR seller_wallet = $1
       ORDER BY created_at DESC`,
      [wallet]
    );
    return Promise.all(rows.map(row => this.withSignatures(row)));
  }

  async getContract(id: string): Promise<Contract | undefined> {
    const { rows } = await this.pool.query<ContractRow>(
      "SELECT * FROM contracts WHERE id = $1",
      [id]
    );
    return rows[0] ? this.withSignatures(rows[0]) : undefined;
  }

  async getChainContractId(id: string): Promise<string | undefined> {
    const { rows } = await this.pool.query<{ chain_contract_id: string }>(
      "SELECT chain_contract_id FROM contracts WHERE id = $1",
      [id]
    );
    return rows[0]?.chain_contract_id.trim();
  }

  async getContractEvents(id: string): Promise<Array<Record<string, unknown>>> {
    const { rows } = await this.pool.query(
      `SELECT id, actor_wallet AS "actorWallet", action, metadata,
              created_at AS "createdAt"
       FROM contract_events WHERE contract_id = $1 ORDER BY created_at ASC`,
      [id]
    );
    return rows;
  }

  async listEvidence(
    contractId: string,
    disputeId?: string
  ): Promise<Array<Record<string, unknown>>> {
    const { rows } = await this.pool.query(
      `SELECT id, contract_id AS "contractId", dispute_id AS "disputeId",
              submitted_by AS "submittedBy", type, storage_reference AS "storageReference",
              content_hash AS "contentHash", submitted_at AS "submittedAt"
       FROM evidence
       WHERE contract_id = $1 AND ($2::uuid IS NULL OR dispute_id = $2)
       ORDER BY submitted_at ASC`,
      [contractId, disputeId ?? null]
    );
    return rows;
  }

  async setEscrowPda(id: string, pda: string): Promise<void> {
    const result = await this.pool.query(
      `UPDATE contracts SET escrow_pda = $2, updated_at = NOW()
       WHERE id = $1 AND (escrow_pda IS NULL OR escrow_pda = $2)`,
      [id, pda]
    );
    if (result.rowCount === 0) {
      throw new RepositoryError("CONFLICT", "Le PDA escrow du contrat est déjà fixé.");
    }
  }

  async acceptContract(
    id: string,
    wallet: string,
    acceptedVersion: number,
    termsHash: string,
    signature?: string
  ): Promise<Contract> {
    return this.withTransaction(async client => {
      const contract = await this.lockContract(client, id);
      this.requireParty(contract, wallet);
      if (contract.status !== "DRAFT" && contract.status !== "PENDING_ACCEPTANCE") {
        throw new RepositoryError("INVALID_STATE", "Le contrat ne peut plus être accepté.");
      }
      if (acceptedVersion !== contract.version) {
        throw new RepositoryError("CONFLICT", "La version acceptée ne correspond pas au contrat.");
      }
      if (termsHash !== (contract as Contract & { termsHash?: string }).termsHash) {
        throw new RepositoryError("CONFLICT", "L'empreinte des conditions ne correspond pas au contrat.");
      }
      await client.query(
        `INSERT INTO acceptances (
           contract_id, party_wallet, accepted_version, terms_hash, signature
         )
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (contract_id, party_wallet, accepted_version) DO NOTHING`,
        [id, wallet, contract.version, termsHash, signature ?? null]
      );
      const { rows } = await client.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM acceptances WHERE contract_id = $1 AND accepted_version = $2",
        [id, contract.version]
      );
      const status: ContractStatus = Number(rows[0].count) === 2
        ? "ACCEPTED"
        : "PENDING_ACCEPTANCE";
      await this.setStatus(client, id, wallet, status, "CONTRACT_ACCEPTED", {
        version: contract.version
      });
      return this.requireContract(client, id);
    });
  }

  async addDeliveryEvidence(
    id: string,
    wallet: string,
    evidence: EvidenceInput
  ): Promise<{ contract: Contract; evidenceId: string }> {
    return this.withTransaction(async client => {
      const contract = await this.lockContract(client, id);
      this.requireParty(contract, wallet);
      if (wallet !== contract.sellerWallet) {
        throw new RepositoryError("FORBIDDEN", "Seul le vendeur peut déclarer une livraison.");
      }
      if (contract.status !== "FUNDED" && contract.status !== "IN_PROGRESS") {
        throw new RepositoryError("INVALID_STATE", "Le contrat n'est pas en cours d'exécution.");
      }
      const evidenceId = randomUUID();
      await client.query(
        `INSERT INTO evidence (id, contract_id, submitted_by, type, storage_reference, content_hash)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          evidenceId,
          id,
          wallet,
          evidence.type,
          evidence.storageReference,
          evidence.contentHash ?? null
        ]
      );
      await this.setStatus(client, id, wallet, "DELIVERED", "DELIVERY_SUBMITTED", {
        evidenceId
      });
      return { contract: await this.requireContract(client, id), evidenceId };
    });
  }

  async confirmCompletion(id: string, wallet: string): Promise<Contract> {
    const contract = await this.getContract(id);
    if (!contract) throw new RepositoryError("NOT_FOUND", "Contrat introuvable.");
    this.requireParty(contract, wallet);
    if (wallet !== contract.buyerWallet) {
      throw new RepositoryError("FORBIDDEN", "Seul l'acheteur peut confirmer la réception.");
    }
    if (contract.status !== "DELIVERED") {
      throw new RepositoryError("INVALID_STATE", "Une livraison doit d'abord être déclarée.");
    }
    return contract;
  }

  async openDispute(
    id: string,
    wallet: string,
    reason: string,
    arbitrator: string | undefined
  ): Promise<Dispute> {
    return this.withTransaction(async client => {
      const contract = await this.lockContract(client, id);
      this.requireParty(contract, wallet);
      if (contract.status !== "FUNDED" && contract.status !== "IN_PROGRESS"
        && contract.status !== "DELIVERED") {
        throw new RepositoryError("INVALID_STATE", "Le litige ne peut pas être ouvert dans cet état.");
      }
      const disputeId = randomUUID();
      const { rows } = await client.query(
        `INSERT INTO disputes (
           id, contract_id, opened_by, reason, status, assigned_arbitrator
         ) VALUES ($1, $2, $3, $4, 'OPEN', $5)
         RETURNING *`,
        [disputeId, id, wallet, reason, arbitrator ?? null]
      );
      await this.setStatus(client, id, wallet, "DISPUTED", "DISPUTE_OPENED", {
        disputeId
      });
      return mapDispute(rows[0]);
    });
  }

  async getDisputeForContract(id: string): Promise<Dispute | undefined> {
    const { rows } = await this.pool.query<Record<string, unknown>>(
      `SELECT d.*, a.buyer_amount_minor, a.seller_amount_minor
       FROM disputes d
       LEFT JOIN contract_allocations a ON a.dispute_id = d.id
       WHERE d.contract_id = $1 ORDER BY d.created_at DESC LIMIT 1`,
      [id]
    );
    return rows[0] ? mapDispute(rows[0]) : undefined;
  }

  async getDispute(id: string): Promise<Dispute | undefined> {
    const { rows } = await this.pool.query<Record<string, unknown>>(
      `SELECT d.*, a.buyer_amount_minor, a.seller_amount_minor
       FROM disputes d
       LEFT JOIN contract_allocations a ON a.dispute_id = d.id
       WHERE d.id = $1`,
      [id]
    );
    return rows[0] ? mapDispute(rows[0]) : undefined;
  }

  async addDisputeEvidence(
    disputeId: string,
    wallet: string,
    evidence: EvidenceInput
  ): Promise<Record<string, unknown>> {
    return this.withTransaction(async client => {
      const disputeResult = await client.query(
        "SELECT * FROM disputes WHERE id = $1 FOR UPDATE",
        [disputeId]
      );
      if (!disputeResult.rows[0]) {
        throw new RepositoryError("NOT_FOUND", "Dossier de litige introuvable.");
      }
      const dispute = mapDispute(disputeResult.rows[0]);
      const contract = await this.lockContract(client, dispute.contractId);
      this.requireParty(contract, wallet);
      if (dispute.status !== "OPEN") {
        throw new RepositoryError("INVALID_STATE", "Le dossier de litige est clôturé.");
      }
      const id = randomUUID();
      const { rows } = await client.query(
        `INSERT INTO evidence (id, contract_id, dispute_id, submitted_by, type, storage_reference, content_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, dispute_id, submitted_by, type, storage_reference, content_hash, submitted_at`,
        [
          id,
          contract.id,
          disputeId,
          wallet,
          evidence.type,
          evidence.storageReference,
          evidence.contentHash ?? null
        ]
      );
      await this.addEvent(client, contract.id, wallet, "DISPUTE_EVIDENCE_ADDED", {
        disputeId,
        evidenceId: id
      });
      return rows[0];
    });
  }

  async decideDispute(
    disputeId: string,
    arbitrator: string,
    decision: DisputeDecision,
    allocation?: { buyerAmountMinor: string; sellerAmountMinor: string }
  ): Promise<Dispute> {
    return this.withTransaction(async client => {
      const { rows } = await client.query(
        "SELECT * FROM disputes WHERE id = $1 FOR UPDATE",
        [disputeId]
      );
      if (!rows[0]) throw new RepositoryError("NOT_FOUND", "Dossier de litige introuvable.");
      const dispute = mapDispute(rows[0]);
      if (!dispute.assignedArbitrator || dispute.assignedArbitrator !== arbitrator) {
        throw new RepositoryError("FORBIDDEN", "Seul l'arbitre désigné peut décider.");
      }
      if (dispute.status !== "OPEN") {
        throw new RepositoryError("INVALID_STATE", "Le dossier a déjà été décidé.");
      }
      const contract = await this.lockContract(client, dispute.contractId);
      if (contract.status !== "DISPUTED") {
        throw new RepositoryError("INVALID_STATE", "Le contrat n'est plus en litige.");
      }
      const buyerAmountMinor = decision === "release"
        ? "0"
        : decision === "refund"
          ? contract.amountMinor
          : allocation?.buyerAmountMinor;
      const sellerAmountMinor = decision === "release"
        ? contract.amountMinor
        : decision === "refund"
          ? "0"
          : allocation?.sellerAmountMinor;
      if (!buyerAmountMinor || !sellerAmountMinor
        || !/^(0|[1-9][0-9]*)$/.test(buyerAmountMinor)
        || !/^(0|[1-9][0-9]*)$/.test(sellerAmountMinor)
        || BigInt(buyerAmountMinor) + BigInt(sellerAmountMinor) !== BigInt(contract.amountMinor)
        || (decision === "partial" && (buyerAmountMinor === "0" || sellerAmountMinor === "0"))) {
        throw new RepositoryError("CONFLICT", "Les allocations doivent être entières, positives pour le partage, et égaler le montant du contrat.");
      }
      const { rows: updated } = await client.query(
        `UPDATE disputes
         SET status = 'DECIDED', decision = $2, decided_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [disputeId, decision]
      );
      await client.query(
        `INSERT INTO contract_allocations (
           contract_id, dispute_id, source, buyer_amount_minor, seller_amount_minor
         ) VALUES ($1, $2, 'arbitrator', $3, $4)`,
        [contract.id, disputeId, buyerAmountMinor, sellerAmountMinor]
      );
      await this.addEvent(client, contract.id, arbitrator, "ARBITER_DECISION_RECORDED", {
        disputeId,
        decision,
        note: "Décision enregistrée; les fonds ne sont pas déclarés réglés avant confirmation on-chain."
      });
      return {
        ...mapDispute(updated[0]),
        buyerAmountMinor,
        sellerAmountMinor
      };
    });
  }

  async getTransactionConfirmation(
    signature: string
  ): Promise<{ contractId: string; operation: TransactionOperation } | undefined> {
    const { rows } = await this.pool.query<{
      contract_id: string;
      operation: TransactionOperation;
    }>(
      "SELECT contract_id, operation FROM transaction_confirmations WHERE signature = $1",
      [signature]
    );
    return rows[0]
      ? { contractId: rows[0].contract_id, operation: rows[0].operation }
      : undefined;
  }

  async getContractAllocation(contractId: string): Promise<ContractAllocation | undefined> {
    const { rows } = await this.pool.query<Record<string, unknown>>(
      `SELECT a.contract_id, a.dispute_id, a.source, d.decision,
              a.buyer_amount_minor, a.seller_amount_minor,
              confirmed_on_chain_at, buyer_claimed, seller_claimed
       FROM contract_allocations a
       LEFT JOIN disputes d ON d.id = a.dispute_id
       WHERE a.contract_id = $1`,
      [contractId]
    );
    const row = rows[0];
    if (!row) return undefined;
    return {
      contractId: String(row.contract_id),
      disputeId: row.dispute_id == null ? null : String(row.dispute_id),
      source: row.source as ContractAllocation["source"],
      decision: row.decision as DisputeDecision | null,
      buyerAmountMinor: String(row.buyer_amount_minor),
      sellerAmountMinor: String(row.seller_amount_minor),
      confirmedOnChain: row.confirmed_on_chain_at != null,
      buyerClaimed: Boolean(row.buyer_claimed),
      sellerClaimed: Boolean(row.seller_claimed)
    };
  }

  async confirmTransaction(
    id: string,
    wallet: string,
    confirmation: TransactionConfirmation
  ): Promise<Contract> {
    return this.withTransaction(async client => {
      const contract = await this.lockContract(client, id);
      if (confirmation.operation === "decide") {
        const { rows } = await client.query(
          `SELECT assigned_arbitrator FROM disputes
           WHERE contract_id = $1 AND status = 'DECIDED'
           ORDER BY decided_at DESC LIMIT 1`,
          [id]
        );
        if (rows[0]?.assigned_arbitrator !== wallet) {
          throw new RepositoryError("FORBIDDEN", "Seul l'arbitre désigné peut confirmer sa décision.");
        }
      } else {
        this.requireParty(contract, wallet);
      }
      if (confirmation.operation !== "decide"
        && confirmation.operation !== "close_escrow"
        && wallet !== contract.buyerWallet
        && wallet !== contract.sellerWallet) {
        throw new RepositoryError("FORBIDDEN", "Seules les parties peuvent signer cette opération.");
      }
      const existing = await client.query(
        "SELECT contract_id, operation FROM transaction_confirmations WHERE signature = $1",
        [confirmation.signature]
      );
      if (existing.rows[0]) {
        if (existing.rows[0].contract_id !== id
          || existing.rows[0].operation !== confirmation.operation) {
          throw new RepositoryError("CONFLICT", "Signature déjà associée à une autre opération.");
        }
        return this.requireContract(client, id);
      }

      if (confirmation.operation === "deliver") {
        const evidence = await client.query(
          "SELECT 1 FROM evidence WHERE contract_id = $1 AND dispute_id IS NULL LIMIT 1",
          [id]
        );
        if (evidence.rowCount === 0) {
          throw new RepositoryError("INVALID_STATE", "Une preuve de livraison est requise.");
        }
      }

      let nextState: ContractStatus = contract.status;
      if (confirmation.operation === "initialize") {
        if (contract.status !== "ACCEPTED" || wallet !== contract.buyerWallet) {
          throw new RepositoryError("INVALID_STATE", "Seul l'acheteur peut initialiser un contrat accepté.");
        }
      } else if (confirmation.operation === "deposit") {
        if (contract.status !== "ACCEPTED" || wallet !== contract.buyerWallet) {
          throw new RepositoryError("INVALID_STATE", "Seul l'acheteur peut financer un contrat accepté.");
        }
        nextState = "FUNDED";
      } else if (confirmation.operation === "deliver") {
        if (wallet !== contract.sellerWallet
          || (contract.status !== "FUNDED" && contract.status !== "DELIVERED")) {
          throw new RepositoryError("INVALID_STATE", "La livraison n'est pas valide dans cet état.");
        }
        nextState = "DELIVERED";
      } else if (confirmation.operation === "confirm_receipt") {
        if (wallet !== contract.buyerWallet || contract.status !== "DELIVERED") {
          throw new RepositoryError("INVALID_STATE", "Seul l'acheteur peut confirmer une livraison.");
        }
        const delivery = await client.query(
          "SELECT 1 FROM transaction_confirmations WHERE contract_id = $1 AND operation = 'deliver'",
          [id]
        );
        if (delivery.rowCount === 0) {
          throw new RepositoryError("INVALID_STATE", "La livraison doit d'abord être confirmée sur Solana.");
        }
        nextState = "CONFIRMED";
      } else if (confirmation.operation === "open_dispute") {
        if (contract.status !== "DISPUTED") {
          throw new RepositoryError("INVALID_STATE", "Le litige doit être enregistré avant sa confirmation on-chain.");
        }
      } else if (confirmation.operation === "decide") {
        const disputeResult = await client.query(
          `SELECT assigned_arbitrator, status FROM disputes
           WHERE contract_id = $1 ORDER BY created_at DESC LIMIT 1`,
          [id]
        );
        const allocation = await client.query(
          `SELECT 1 FROM contract_allocations
           WHERE contract_id = $1 AND source = 'arbitrator'`,
          [id]
        );
        if (contract.status !== "DISPUTED"
          || disputeResult.rows[0]?.status !== "DECIDED"
          || disputeResult.rows[0]?.assigned_arbitrator !== wallet
          || allocation.rowCount === 0) {
          throw new RepositoryError("INVALID_STATE", "Une décision et ses allocations doivent être enregistrées avant la confirmation on-chain.");
        }
        nextState = "AWAITING_CLAIMS";
      } else if (confirmation.operation === "expire") {
        if (!["FUNDED", "DELIVERED", "DISPUTED"].includes(contract.status)) {
          throw new RepositoryError("INVALID_STATE", "Le contrat ne peut pas expirer dans cet état.");
        }
        const dispute = contract.status === "DISPUTED"
          ? await client.query(
              "SELECT id FROM disputes WHERE contract_id = $1 AND status = 'OPEN' ORDER BY created_at DESC LIMIT 1",
              [id]
            )
          : { rows: [] as Array<{ id: string }> };
        const source = contract.status === "DISPUTED"
          ? "expired_arbitrator"
          : "expired_unconfirmed";
        await client.query(
          `INSERT INTO contract_allocations (
             contract_id, dispute_id, source, buyer_amount_minor, seller_amount_minor,
             decision_signature, confirmed_on_chain_at
           ) VALUES ($1, $2, $3, $4, 0, $5, NOW())`,
          [id, dispute.rows[0]?.id ?? null, source, contract.amountMinor, confirmation.signature]
        );
        if (dispute.rows[0]) {
          await client.query(
            "UPDATE disputes SET status = 'EXPIRED' WHERE id = $1",
            [dispute.rows[0].id]
          );
        }
        nextState = "AWAITING_CLAIMS";
      } else if (confirmation.operation === "release") {
        if (contract.status !== "CONFIRMED"
          || (wallet !== contract.buyerWallet && wallet !== contract.sellerWallet)) {
          throw new RepositoryError("INVALID_STATE", "La libération exige une réception confirmée.");
        }
        nextState = "SETTLED";
      } else if (confirmation.operation === "claim") {
        const allocationResult = await client.query(
          `SELECT * FROM contract_allocations WHERE contract_id = $1 FOR UPDATE`,
          [id]
        );
        const allocation = allocationResult.rows[0];
        if (!allocation || allocation.confirmed_on_chain_at == null
          || (contract.status !== "AWAITING_CLAIMS" && contract.status !== "PARTIALLY_SETTLED")) {
          throw new RepositoryError("INVALID_STATE", "Aucune allocation confirmée n'est disponible.");
        }
        const isBuyer = wallet === contract.buyerWallet;
        const amount = String(isBuyer ? allocation.buyer_amount_minor : allocation.seller_amount_minor);
        const claimed = Boolean(isBuyer ? allocation.buyer_claimed : allocation.seller_claimed);
        if (!isBuyer && wallet !== contract.sellerWallet) {
          throw new RepositoryError("FORBIDDEN", "Le wallet ne peut réclamer cette allocation.");
        }
        if (amount === "0" || claimed) {
          throw new RepositoryError("INVALID_STATE", "Cette allocation est vide ou déjà réclamée.");
        }
        await client.query(
          `UPDATE contract_allocations
           SET buyer_claimed = CASE WHEN $2 THEN TRUE ELSE buyer_claimed END,
               seller_claimed = CASE WHEN $2 THEN seller_claimed ELSE TRUE END,
               buyer_claimed_signature = CASE WHEN $2 THEN $3 ELSE buyer_claimed_signature END,
               seller_claimed_signature = CASE WHEN $2 THEN seller_claimed_signature ELSE $3 END,
               buyer_claimed_at = CASE WHEN $2 THEN NOW() ELSE buyer_claimed_at END,
               seller_claimed_at = CASE WHEN $2 THEN seller_claimed_at ELSE NOW() END
           WHERE contract_id = $1`,
          [id, isBuyer, confirmation.signature]
        );
        const buyerDone = isBuyer || BigInt(String(allocation.buyer_amount_minor)) === 0n
          || Boolean(allocation.buyer_claimed);
        const sellerDone = !isBuyer || BigInt(String(allocation.seller_amount_minor)) === 0n
          || Boolean(allocation.seller_claimed);
        nextState = buyerDone && sellerDone ? "SETTLED" : "PARTIALLY_SETTLED";
      } else if (confirmation.operation === "cancel") {
        if (contract.status !== "ACCEPTED") {
          throw new RepositoryError("INVALID_STATE", "L'annulation mutuelle est uniquement possible avant financement.");
        }
        nextState = "CANCELLED";
      } else if (confirmation.operation === "close_escrow") {
        if (!["ACCEPTED", "SETTLED", "CANCELLED"].includes(contract.status)
          || wallet !== contract.buyerWallet) {
          throw new RepositoryError("INVALID_STATE", "Le compte escrow ne peut pas être fermé dans cet état.");
        }
      } else {
        throw new RepositoryError("INVALID_STATE", "Opération Solana non prise en charge.");
      }
      const inserted = await client.query(
        `INSERT INTO transaction_confirmations (contract_id, signature, operation, actor_wallet, on_chain_confirmed_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (signature) DO NOTHING
         RETURNING signature`,
        [id, confirmation.signature, confirmation.operation, wallet]
      );
      if (inserted.rowCount === 0) {
        const duplicate = await client.query(
          "SELECT contract_id, operation FROM transaction_confirmations WHERE signature = $1",
          [confirmation.signature]
        );
        if (duplicate.rows[0]?.contract_id !== id
          || duplicate.rows[0]?.operation !== confirmation.operation) {
          throw new RepositoryError("CONFLICT", "Signature déjà associée à une autre opération.");
        }
        return this.requireContract(client, id);
      }
      if (confirmation.operation === "decide") {
        await client.query(
          `UPDATE contract_allocations
           SET decision_signature = $2, confirmed_on_chain_at = NOW()
           WHERE contract_id = $1 AND source = 'arbitrator'`,
          [id, confirmation.signature]
        );
        await client.query(
          "UPDATE disputes SET frozen_on_chain = TRUE WHERE contract_id = $1 AND status = 'DECIDED'",
          [id]
        );
      }
      if (confirmation.operation === "confirm_receipt") {
        await client.query(
          `INSERT INTO completion_confirmations (contract_id, buyer_wallet)
           VALUES ($1, $2) ON CONFLICT (contract_id) DO NOTHING`,
          [id, wallet]
        );
      }
      if (nextState !== contract.status) {
        await this.setStatus(
          client,
          id,
          wallet,
          nextState,
          "CHAIN_TRANSACTION_CONFIRMED",
          { signature: confirmation.signature, operation: confirmation.operation }
        );
      } else {
        await this.addEvent(client, id, wallet, "CHAIN_TRANSACTION_CONFIRMED", {
          signature: confirmation.signature,
          operation: confirmation.operation
        });
      }
      return this.requireContract(client, id);
    });
  }

  async createAuthChallenge(
    wallet: string,
    message: string,
    expiresAt: Date
  ): Promise<string> {
    const id = randomUUID();
    await this.pool.query(
      "DELETE FROM auth_challenges WHERE expires_at < NOW() - INTERVAL '1 day' OR consumed_at < NOW() - INTERVAL '1 day'"
    );
    await this.pool.query(
      "INSERT INTO auth_challenges (nonce, wallet_address, message, expires_at) VALUES ($1, $2, $3, $4)",
      [id, wallet, message, expiresAt]
    );
    return id;
  }

  async getAuthChallenge(
    nonce: string,
    wallet: string
  ): Promise<AuthChallenge | undefined> {
    const { rows } = await this.pool.query(
      `SELECT message, expires_at FROM auth_challenges
       WHERE nonce = $1 AND wallet_address = $2 AND consumed_at IS NULL`,
      [nonce, wallet]
    );
    if (!rows[0]) return undefined;
    return {
      message: String(rows[0].message),
      expiresAt: rows[0].expires_at as Date
    };
  }

  async setAuthChallengeMessage(nonce: string, message: string): Promise<void> {
    await this.pool.query(
      "UPDATE auth_challenges SET message = $2 WHERE nonce = $1 AND consumed_at IS NULL",
      [nonce, message]
    );
  }

  async consumeAuthChallenge(
    nonce: string,
    wallet: string,
    now: Date
  ): Promise<string | undefined> {
    return this.withTransaction(async client => {
      const { rows } = await client.query(
        `UPDATE auth_challenges
         SET consumed_at = $3
         WHERE nonce = $1 AND wallet_address = $2
           AND consumed_at IS NULL AND expires_at > $3
         RETURNING message`,
        [nonce, wallet, now]
      );
      return rows[0]?.message as string | undefined;
    });
  }

  async createSession(wallet: string, tokenHash: Buffer, expiresAt: Date): Promise<void> {
    await this.pool.query(
      "DELETE FROM auth_sessions WHERE expires_at < NOW() - INTERVAL '1 day' OR revoked_at < NOW() - INTERVAL '1 day'"
    );
    await this.pool.query(
      `INSERT INTO users (id, display_name, wallet_address)
       VALUES ($1, $2, $3)
       ON CONFLICT (wallet_address) DO NOTHING`,
      [randomUUID(), wallet, wallet]
    );
    await this.pool.query(
      "INSERT INTO auth_sessions (id, wallet_address, token_hash, expires_at) VALUES ($1, $2, $3, $4)",
      [randomUUID(), wallet, tokenHash, expiresAt]
    );
  }

  async resolveSession(tokenHash: Buffer, now: Date): Promise<string | undefined> {
    const { rows } = await this.pool.query(
      `SELECT wallet_address FROM auth_sessions
       WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > $2`,
      [tokenHash, now]
    );
    return rows[0]?.wallet_address as string | undefined;
  }

  async revokeSession(tokenHash: Buffer): Promise<void> {
    await this.pool.query(
      "UPDATE auth_sessions SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL",
      [tokenHash]
    );
  }

  async getIdempotent(
    wallet: string,
    key: string
  ): Promise<{ requestHash: string; status: number; body: unknown } | undefined> {
    const { rows } = await this.pool.query<{
      request_hash: string;
      response_status: number;
      response_body: unknown;
    }>(
      `SELECT request_hash, response_status, response_body
       FROM idempotency_keys WHERE wallet = $1 AND key = $2`,
      [wallet, key]
    );
    return rows[0]
      ? {
          requestHash: rows[0].request_hash,
          status: rows[0].response_status,
          body: rows[0].response_body
        }
      : undefined;
  }

  async saveIdempotent(
    wallet: string,
    key: string,
    response: { requestHash: string; status: number; body: unknown }
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO idempotency_keys (
         wallet, key, request_hash, response_status, response_body
       ) VALUES ($1, $2, $3, $4, $5::jsonb)
       ON CONFLICT (wallet, key) DO NOTHING`,
      [
        wallet,
        key,
        response.requestHash,
        response.status,
        JSON.stringify(response.body)
      ]
    );
  }

  private async withSignatures(row: ContractRow): Promise<Contract> {
    const { rows } = await this.pool.query<{ signature: string }>(
      "SELECT signature FROM transaction_confirmations WHERE contract_id = $1 ORDER BY created_at",
      [row.id]
    );
    return mapContract(row, rows.map(item => item.signature));
  }

  private async lockContract(client: PoolClient, id: string): Promise<Contract> {
    const { rows } = await client.query<ContractRow>(
      "SELECT * FROM contracts WHERE id = $1 FOR UPDATE",
      [id]
    );
    if (!rows[0]) throw new RepositoryError("NOT_FOUND", "Contrat introuvable.");
    return mapContract(rows[0]);
  }

  private async requireContract(client: PoolClient, id: string): Promise<Contract> {
    const { rows } = await client.query<ContractRow>(
      "SELECT * FROM contracts WHERE id = $1",
      [id]
    );
    if (!rows[0]) throw new RepositoryError("NOT_FOUND", "Contrat introuvable.");
    const { rows: signatures } = await client.query<{ signature: string }>(
      "SELECT signature FROM transaction_confirmations WHERE contract_id = $1 ORDER BY created_at",
      [id]
    );
    return mapContract(rows[0], signatures.map(item => item.signature));
  }

  private requireParty(contract: Contract, wallet: string): void {
    if (wallet !== contract.creatorId && wallet !== contract.buyerWallet
      && wallet !== contract.sellerWallet) {
      throw new RepositoryError("FORBIDDEN", "Vous n'êtes pas autorisé à accéder à ce contrat.");
    }
  }

  private async setStatus(
    client: PoolClient,
    id: string,
    actor: string,
    status: ContractStatus,
    action: string,
    metadata: Record<string, unknown>
  ): Promise<void> {
    await client.query(
      "UPDATE contracts SET status = $2, updated_at = NOW() WHERE id = $1",
      [id, status]
    );
    await this.addEvent(client, id, actor, action, { ...metadata, status });
  }

  private async addEvent(
    client: PoolClient,
    contractId: string,
    actor: string,
    action: string,
    metadata: Record<string, unknown>
  ): Promise<void> {
    await client.query(
      `INSERT INTO contract_events (id, contract_id, actor_wallet, action, metadata)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [randomUUID(), contractId, actor, action, JSON.stringify(metadata)]
    );
  }

  private async withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
