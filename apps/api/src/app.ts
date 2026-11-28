import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { createHash, randomUUID } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import pino from "pino";
import { z } from "zod";
import type { Contract } from "@trustpay/shared";
import {
  AuthenticationError,
  WalletAuthService,
  verifyWalletSignature
} from "./auth.js";
import {
  RepositoryError,
  type TrustPayRepository
} from "./repository.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  deriveAssociatedTokenAddress,
  deriveChainContractId,
  deriveEscrowAddress,
  type SignatureVerifier,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID
} from "./solana.js";

const publicKeySchema = z.string().refine(value => {
  try {
    return new PublicKey(value).toBase58() === value;
  } catch {
    return false;
  }
}, "Adresse Solana invalide.");
const uuidSchema = z.string().uuid();
const minorAmountSchema = z.string().regex(/^[1-9][0-9]*$/).refine(
  value => BigInt(value) <= 18_446_744_073_709_551_615n,
  "Le montant dépasse la limite u64 du programme escrow."
);
const allocationAmountSchema = z.string().regex(/^(0|[1-9][0-9]*)$/).refine(
  value => BigInt(value) <= 18_446_744_073_709_551_615n,
  "L'allocation dépasse la limite u64 du programme escrow."
);

const createSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(5000),
  amountMinor: minorAmountSchema,
  tokenMint: publicKeySchema,
  dueAt: z.string().datetime({ offset: true }),
  acceptanceCriteria: z.string().trim().min(10).max(5000),
  buyerWallet: publicKeySchema,
  sellerWallet: publicKeySchema,
  reviewPeriodSecs: z.number().int().min(60).max(7776000).optional(),
  disputeTimeoutSecs: z.number().int().min(60).max(7776000).optional()
}).strict();

const acceptSchema = z.object({
  acceptedVersion: z.number().int().positive(),
  termsHash: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  signature: z.string().min(80).max(100).regex(/^[A-Za-z0-9+/]+={0,2}$/).optional()
}).strict();

const challengeSchema = z.object({
  walletAddress: publicKeySchema
}).strict();

const verifyAuthSchema = z.object({
  walletAddress: publicKeySchema,
  nonce: uuidSchema,
  signature: z.string().min(80).max(100).regex(/^[A-Za-z0-9+/]+={0,2}$/)
}).strict();

const confirmSchema = z.object({
  signature: z.string().min(64).max(96).regex(/^[1-9A-HJ-NP-Za-km-z]+$/),
  operation: z.enum([
    "initialize", "deposit", "deliver", "confirm_receipt", "open_dispute",
    "decide", "expire", "release", "claim", "cancel", "close_escrow"
  ]),
  escrowPda: publicKeySchema.optional()
}).strict();

const evidenceSchema = z.object({
  type: z.enum(["url", "hash", "document"]),
  storageReference: z.string().trim().min(1).max(2048),
  contentHash: z.string().regex(/^sha256:[a-fA-F0-9]{64}$/).optional()
}).strict().superRefine((evidence, context) => {
  if (evidence.type !== "url") return;
  try {
    const url = new URL(evidence.storageReference);
    if (!["https:", "ipfs:"].includes(url.protocol)
      || url.username !== "" || url.password !== "") {
      context.addIssue({
        code: "custom",
        message: "La référence doit utiliser https:// ou ipfs:// sans identifiants."
      });
    }
  } catch {
    context.addIssue({
      code: "custom",
      message: "Référence URL invalide."
    });
  }
});

const disputeSchema = z.object({
  reason: z.string().trim().min(10).max(5000)
}).strict();

const decisionSchema = z.object({
  decision: z.enum(["release", "refund", "partial"]),
  buyerAmountMinor: allocationAmountSchema.optional(),
  sellerAmountMinor: allocationAmountSchema.optional()
}).strict().superRefine((decision, context) => {
  const amountsPresent = decision.buyerAmountMinor !== undefined
    && decision.sellerAmountMinor !== undefined;
  if ((decision.decision === "partial") !== amountsPresent) {
    context.addIssue({
      code: "custom",
      message: "Les allocations acheteur et vendeur sont requises uniquement pour une décision partielle."
    });
  }
});

function safeIssues(error: z.ZodError) {
  return error.issues.map(issue => ({
    code: issue.code,
    path: issue.path,
    message: issue.message
  }));
}

function computeTermsHash(input: {
  title: string;
  description: string;
  amountMinor: string;
  tokenMint: string;
  dueAt: string;
  acceptanceCriteria: string;
  buyerWallet: string;
  sellerWallet: string;
  reviewPeriodSecs: number;
  disputeTimeoutSecs: number;
  version: number;
}) {
  const canonical = JSON.stringify([
    input.version,
    input.title,
    input.description,
    input.amountMinor,
    input.tokenMint,
    "devnet",
    input.dueAt,
    input.acceptanceCriteria,
    input.buyerWallet,
    input.sellerWallet,
    input.reviewPeriodSecs,
    input.disputeTimeoutSecs
  ]);
  return `sha256:${createHash("sha256")
    .update("trustpay:terms:v1:", "utf8")
    .update(canonical, "utf8")
    .digest("hex")}`;
}

export interface AppOptions {
  repository: TrustPayRepository;
  auth: Pick<
    WalletAuthService,
    "createChallenge" | "verifyChallenge" | "authenticate" | "revoke"
  >;
  verifier?: SignatureVerifier;
  escrowProgramId?: string;
  arbiterWallet?: string;
  allowedOrigins?: string[];
  logger?: pino.Logger;
}

export function createApp(options: AppOptions) {
  const app = express();
  const logger = options.logger ?? pino({ level: "silent" });
  const origins = new Set(options.allowedOrigins ?? [
    "http://localhost:3000",
    "http://127.0.0.1:3000"
  ]);
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler(_req, res) {
      res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: "Trop de requêtes; réessayez plus tard.",
          details: [],
          requestId: res.locals.requestId
        }
      });
    }
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler(_req, res) {
      res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: "Trop de tentatives d'authentification; réessayez plus tard.",
          details: [],
          requestId: res.locals.requestId
        }
      });
    }
  });

  app.use((req, res, next) => {
    res.locals.requestId = randomUUID();
    res.setHeader("x-request-id", res.locals.requestId);
    next();
  });
  app.use(helmet());
  app.use(cors({
    origin(origin, callback) {
      if (!origin || origins.has(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Origin not allowed"));
      }
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
    maxAge: 600
  }));
  app.use(express.json({ limit: "64kb", strict: true }));
  app.use("/api/v1", apiLimiter);

  function error(
    res: Response,
    status: number,
    code: string,
    message: string,
    details: unknown[] = []
  ) {
    res.status(status).json({
      error: { code, message, details, requestId: res.locals.requestId }
    });
  }

  async function authenticatedWallet(req: Request): Promise<string | undefined> {
    return options.auth.authenticate(req.header("authorization"));
  }

  async function partyContract(
    req: Request,
    res: Response,
    id: string,
    wallet: string
  ): Promise<Contract | undefined> {
    const contract = await options.repository.getContract(id);
    if (!contract) {
      error(res, 404, "CONTRACT_NOT_FOUND", "Contrat introuvable.");
      return undefined;
    }
    if (
      wallet !== contract.creatorId
      && wallet !== contract.buyerWallet
      && wallet !== contract.sellerWallet
    ) {
      error(res, 403, "FORBIDDEN", "Vous n'êtes pas autorisé à accéder à ce contrat.");
      return undefined;
    }
    return contract;
  }

  async function requireWallet(req: Request, res: Response): Promise<string | undefined> {
    const wallet = await authenticatedWallet(req);
    if (!wallet) {
      error(res, 401, "UNAUTHORIZED", "Authentification wallet requise.");
      return undefined;
    }
    return wallet;
  }

  async function idempotent(
    req: Request,
    res: Response,
    wallet: string,
    run: () => Promise<{ status: number; body: unknown }>
  ): Promise<void> {
    const key = req.header("idempotency-key");
    if (!key) {
      const result = await run();
      res.status(result.status).json(result.body);
      return;
    }
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) {
      error(res, 400, "VALIDATION_ERROR", "Idempotency-Key invalide.");
      return;
    }
    const requestHash = createHash("sha256")
      .update(req.method, "utf8")
      .update("\0", "utf8")
      .update(req.originalUrl, "utf8")
      .update("\0", "utf8")
      .update(JSON.stringify(req.body), "utf8")
      .digest("hex");
    const saved = await options.repository.getIdempotent(wallet, key);
    if (saved) {
      if (saved.requestHash !== requestHash) {
        error(res, 422, "IDEMPOTENCY_KEY_REUSED", "Cette clé a déjà été utilisée pour une autre requête.");
        return;
      }
      res.setHeader("Idempotent-Replayed", "true");
      res.status(saved.status).json(saved.body);
      return;
    }
    const result = await run();
    if (result.status >= 200 && result.status < 300) {
      await options.repository.saveIdempotent(wallet, key, {
        requestHash,
        status: result.status,
        body: result.body
      });
    }
    res.status(result.status).json(result.body);
  }

  app.get("/api/v1/health", async (_req, res) => {
    try {
      await options.repository.ping();
      res.json({
        status: "ok",
        network: "devnet",
        timestamp: new Date().toISOString()
      });
    } catch {
      error(res, 503, "DEPENDENCY_UNAVAILABLE", "La base de données est indisponible.");
    }
  });

  app.post("/api/v1/auth/challenge", authLimiter, async (req, res) => {
    const parsed = challengeSchema.safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Adresse wallet invalide.", safeIssues(parsed.error));
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json(await options.auth.createChallenge(parsed.data.walletAddress));
  });

  app.post("/api/v1/auth/verify", authLimiter, async (req, res) => {
    const parsed = verifyAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Demande d'authentification invalide.", safeIssues(parsed.error));
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json(await options.auth.verifyChallenge(
      parsed.data.walletAddress,
      parsed.data.nonce,
      parsed.data.signature
    ));
  });

  app.post("/api/v1/auth/logout", async (req, res) => {
    const wallet = await requireWallet(req, res);
    if (!wallet) return;
    await options.auth.revoke(req.header("authorization"));
    res.status(204).end();
  });

  app.post("/api/v1/contracts", async (req, res) => {
    const wallet = await requireWallet(req, res);
    if (!wallet) return;
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Entrée de contrat invalide.", safeIssues(parsed.error));
      return;
    }
    if (parsed.data.buyerWallet === parsed.data.sellerWallet) {
      error(res, 400, "VALIDATION_ERROR", "Acheteur et vendeur doivent être différents.");
      return;
    }
    if (wallet !== parsed.data.buyerWallet && wallet !== parsed.data.sellerWallet) {
      error(res, 403, "FORBIDDEN", "Le créateur doit être l'une des parties du contrat.");
      return;
    }
    if (Date.parse(parsed.data.dueAt) <= Date.now()) {
      error(res, 400, "VALIDATION_ERROR", "L'échéance doit être dans le futur.");
      return;
    }
    await idempotent(req, res, wallet, async () => {
      const id = randomUUID();
      const reviewPeriodSecs = parsed.data.reviewPeriodSecs ?? 604800;
      const disputeTimeoutSecs = parsed.data.disputeTimeoutSecs ?? 604800;
      const termsHash = computeTermsHash({
        ...parsed.data,
        reviewPeriodSecs,
        disputeTimeoutSecs,
        version: 1
      });
      const contract = await options.repository.createContract(
        {
          ...parsed.data,
          reviewPeriodSecs,
          disputeTimeoutSecs,
          termsHash
        },
        wallet,
        id,
        deriveChainContractId(id)
      );
      return { status: 201, body: contract };
    });
  });

  app.get("/api/v1/contracts", async (req, res) => {
    const wallet = await requireWallet(req, res);
    if (!wallet) return;
    res.json(await options.repository.listContracts(wallet));
  });

  app.get("/api/v1/contracts/:contractId", async (req, res) => {
    const wallet = await requireWallet(req, res);
    if (!wallet) return;
    if (!uuidSchema.safeParse(req.params.contractId).success) {
      error(res, 400, "VALIDATION_ERROR", "Identifiant de contrat invalide.");
      return;
    }
    const contract = await partyContract(req, res, req.params.contractId, wallet);
    if (!contract) return;
    const events = await options.repository.getContractEvents(contract.id);
    const evidence = await options.repository.listEvidence(contract.id);
    res.json({ ...contract, events, evidence });
  });

  app.post("/api/v1/contracts/:contractId/accept", async (req, res) => {
    const wallet = await requireWallet(req, res);
    if (!wallet) return;
    if (!uuidSchema.safeParse(req.params.contractId).success) {
      error(res, 400, "VALIDATION_ERROR", "Identifiant de contrat invalide.");
      return;
    }
    const parsed = acceptSchema.safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Acceptation invalide.", safeIssues(parsed.error));
      return;
    }
    await idempotent(req, res, wallet, async () => {
      const current = await options.repository.getContract(req.params.contractId);
      if (!current) {
        throw new RepositoryError("NOT_FOUND", "Contrat introuvable.");
      }
      if (parsed.data.acceptedVersion !== current.version) {
        throw new RepositoryError("CONFLICT", "La version acceptée ne correspond pas.");
      }
      const storedTermsHash = (current as Contract & { termsHash?: string }).termsHash;
      if (!storedTermsHash || parsed.data.termsHash !== storedTermsHash) {
        throw new RepositoryError("CONFLICT", "L'empreinte des conditions ne correspond pas.");
      }
      if (
        parsed.data.signature
        && !verifyWalletSignature(
          wallet,
          `TrustPay contract acceptance\nContract: ${current.id}\nVersion: ${current.version}\nTerms: ${storedTermsHash}`,
          parsed.data.signature
        )
      ) {
        throw new AuthenticationError("INVALID_SIGNATURE", "Signature d'acceptation invalide.");
      }
      const contract = await options.repository.acceptContract(
        req.params.contractId,
        wallet,
        parsed.data.acceptedVersion,
        parsed.data.termsHash,
        parsed.data.signature
      );
      return { status: 200, body: contract };
    });
  });

  app.post("/api/v1/contracts/:contractId/funding-intent", async (req, res) => {
    const wallet = await requireWallet(req, res);
    if (!wallet) return;
    if (!uuidSchema.safeParse(req.params.contractId).success) {
      error(res, 400, "VALIDATION_ERROR", "Identifiant de contrat invalide.");
      return;
    }
    const contract = await partyContract(req, res, req.params.contractId, wallet);
    if (!contract) return;
    if (contract.status !== "ACCEPTED") {
      error(res, 409, "INVALID_STATE", "Les deux parties doivent accepter avant le financement.");
      return;
    }
    if (wallet !== contract.buyerWallet) {
      error(res, 403, "FORBIDDEN", "Seul l'acheteur peut financer le contrat.");
      return;
    }
    if (!options.verifier || !options.escrowProgramId) {
      error(res, 503, "ESCROW_NOT_CONFIGURED", "Le programme escrow ou le RPC n'est pas configuré.");
      return;
    }
    const mintLookup = await options.verifier.tokenProgramForMint(contract.tokenMint);
    if (mintLookup.state === "unavailable") {
      error(res, 503, "RPC_UNAVAILABLE", "Le RPC Solana est indisponible.");
      return;
    }
    if (mintLookup.state !== "valid") {
      error(res, 422, "INVALID_TOKEN_MINT", "Le mint n'est pas un token SPL disponible sur Devnet.");
      return;
    }
    const tokenProgram = mintLookup.tokenProgram;
    const chainContractId = await options.repository.getChainContractId(contract.id);
    if (!chainContractId) {
      error(res, 500, "CONTRACT_CHAIN_ID_MISSING", "Identifiant on-chain manquant.");
      return;
    }
    const escrowPda = deriveEscrowAddress(options.escrowProgramId, chainContractId);
    if (
      !options.arbiterWallet
      || !publicKeySchema.safeParse(options.arbiterWallet).success
      || options.arbiterWallet === contract.buyerWallet
      || options.arbiterWallet === contract.sellerWallet
    ) {
      error(res, 503, "ARBITER_NOT_CONFIGURED", "Le wallet arbitre Devnet doit être valide et distinct des parties.");
      return;
    }
    await options.repository.setEscrowPda(contract.id, escrowPda);
    res.json({
      network: "devnet",
      contractId: contract.id,
      contractIdBytes: chainContractId,
      programId: options.escrowProgramId,
      escrowPda,
      mint: contract.tokenMint,
      amountMinor: contract.amountMinor,
      tokenProgram,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      escrowTokenAccount: deriveAssociatedTokenAddress(
        escrowPda,
        contract.tokenMint,
        tokenProgram
      ),
      depositorTokenAccount: deriveAssociatedTokenAddress(
        contract.buyerWallet,
        contract.tokenMint,
        tokenProgram
      ),
      payer: contract.buyerWallet,
      depositor: contract.buyerWallet,
      beneficiary: contract.sellerWallet,
      arbitrator: options.arbiterWallet ?? null,
      requiredInstructions: ["initialize", "deposit"],
      note: "Les instructions doivent être construites et signées par le wallet acheteur."
    });
  });

  app.post("/api/v1/contracts/:contractId/transactions/confirm", async (req, res) => {
    const wallet = await requireWallet(req, res);
    if (!wallet) return;
    if (!uuidSchema.safeParse(req.params.contractId).success) {
      error(res, 400, "VALIDATION_ERROR", "Identifiant de contrat invalide.");
      return;
    }
    const parsed = confirmSchema.safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Confirmation invalide.", safeIssues(parsed.error));
      return;
    }
    const contract = await options.repository.getContract(req.params.contractId);
    if (!contract) {
      error(res, 404, "CONTRACT_NOT_FOUND", "Contrat introuvable.");
      return;
    }
    const isParty = wallet === contract.creatorId
      || wallet === contract.buyerWallet
      || wallet === contract.sellerWallet;
    if (!isParty && !(parsed.data.operation === "decide" && wallet === options.arbiterWallet)) {
      error(res, 403, "FORBIDDEN", "Vous n'êtes pas autorisé pour cette opération.");
      return;
    }
    const escrowPda = contract.escrowPda;
    if (parsed.data.escrowPda && parsed.data.escrowPda !== escrowPda) {
      error(res, 400, "VALIDATION_ERROR", "Le PDA ne correspond pas au contrat.");
      return;
    }

    const operationWallet = parsed.data.operation === "initialize"
      || parsed.data.operation === "deposit"
      || parsed.data.operation === "confirm_receipt"
      || parsed.data.operation === "close_escrow"
        ? contract.buyerWallet
        : parsed.data.operation === "deliver"
          ? contract.sellerWallet
          : parsed.data.operation === "decide"
            ? options.arbiterWallet
            : wallet;
    if (
      !operationWallet
      || wallet !== operationWallet
      || (parsed.data.operation === "open_dispute"
        && wallet !== contract.buyerWallet && wallet !== contract.sellerWallet)
    ) {
      error(res, 403, "FORBIDDEN", "Ce wallet n'est pas autorisé pour cette opération on-chain.");
      return;
    }
    const previousConfirmation = await options.repository.getTransactionConfirmation(
      parsed.data.signature
    );
    if (previousConfirmation) {
      if (
        previousConfirmation.contractId !== contract.id
        || previousConfirmation.operation !== parsed.data.operation
      ) {
        error(res, 409, "CONFLICT", "Signature déjà associée à une autre opération.");
        return;
      }
      res.json(contract);
      return;
    }
    if (!options.verifier || !options.escrowProgramId) {
      error(res, 503, "RPC_NOT_CONFIGURED", "Le vérificateur Solana n'est pas configuré.");
      return;
    }
    const chainContractId = await options.repository.getChainContractId(contract.id);
    if (!chainContractId || !escrowPda) {
      error(res, 409, "FUNDING_INTENT_REQUIRED", "Obtenez d'abord l'intention de financement.");
      return;
    }
    let arbitrationDecision: "release" | "refund" | "partial" | undefined;
    let allocation: {
      buyerAmountMinor: string;
      sellerAmountMinor: string;
      buyerClaimed: boolean;
      sellerClaimed: boolean;
      source: "arbitrator" | "expired_unconfirmed" | "expired_arbitrator";
      decision: "release" | "refund" | "partial" | null;
    } | undefined;
    if (parsed.data.operation === "decide") {
      const dispute = await options.repository.getDisputeForContract(contract.id);
      if (!dispute || dispute.status !== "DECIDED" || !dispute.decision
        || !dispute.buyerAmountMinor || !dispute.sellerAmountMinor) {
        error(res, 409, "INVALID_STATE", "L'arbitre doit d'abord enregistrer une décision.");
        return;
      }
      arbitrationDecision = dispute.decision;
      allocation = {
        buyerAmountMinor: dispute.buyerAmountMinor,
        sellerAmountMinor: dispute.sellerAmountMinor,
        buyerClaimed: false,
        sellerClaimed: false,
        source: "arbitrator",
        decision: dispute.decision
      };
    } else if (parsed.data.operation === "claim") {
      const onChainAllocation = await options.repository.getContractAllocation(contract.id);
      if (!onChainAllocation?.confirmedOnChain) {
        error(res, 409, "INVALID_STATE", "Aucune allocation confirmée on-chain n'est disponible.");
        return;
      }
      allocation = {
        buyerAmountMinor: onChainAllocation.buyerAmountMinor,
        sellerAmountMinor: onChainAllocation.sellerAmountMinor,
        buyerClaimed: onChainAllocation.buyerClaimed,
        sellerClaimed: onChainAllocation.sellerClaimed,
        source: onChainAllocation.source,
        decision: onChainAllocation.decision
      };
      arbitrationDecision = onChainAllocation.decision ?? undefined;
    } else if (parsed.data.operation === "expire") {
      const expirySource = contract.status === "DISPUTED"
        ? "expired_arbitrator"
        : "expired_unconfirmed";
      if (expirySource === "expired_arbitrator") {
        const dispute = await options.repository.getDisputeForContract(contract.id);
        if (!dispute || dispute.status !== "OPEN") {
          error(res, 409, "INVALID_STATE", "Aucun litige ouvert ne peut expirer.");
          return;
        }
      }
      allocation = {
        buyerAmountMinor: contract.amountMinor,
        sellerAmountMinor: "0",
        buyerClaimed: false,
        sellerClaimed: false,
        source: expirySource,
        decision: null
      };
    }

    const verification = await options.verifier.verify(parsed.data.signature, {
      contract,
      chainContractId,
      escrowPda,
      programId: options.escrowProgramId,
      operation: parsed.data.operation,
      actorWallet: wallet,
      arbitratorWallet: options.arbiterWallet,
      arbitrationDecision,
      expirySource: parsed.data.operation === "expire"
        ? allocation?.source === "expired_arbitrator"
          ? "expired_arbitrator"
          : "expired_unconfirmed"
        : undefined,
      allocation
    });
    if (verification.state === "pending") {
      res.setHeader("Retry-After", "3");
      error(res, 202, "TRANSACTION_PENDING", "Transaction Solana en attente de confirmation.");
      return;
    }
    if (verification.state === "unavailable") {
      res.setHeader("Retry-After", "5");
      error(res, 503, "RPC_UNAVAILABLE", "Le RPC Solana est indisponible; réessayez avec la même signature.");
      return;
    }
    if (verification.state === "failed") {
      error(res, 422, "TRANSACTION_FAILED", "La signature ne valide pas l'opération attendue.", [
        verification.reason
      ]);
      return;
    }
    res.json(await options.repository.confirmTransaction(
      contract.id,
      wallet,
      parsed.data
    ));
  });

  app.post("/api/v1/contracts/:contractId/delivery", async (req, res) => {
    const wallet = await requireWallet(req, res);
    if (!wallet) return;
    if (!uuidSchema.safeParse(req.params.contractId).success) {
      error(res, 400, "VALIDATION_ERROR", "Identifiant de contrat invalide.");
      return;
    }
    const parsed = evidenceSchema.safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Preuve de livraison invalide.", safeIssues(parsed.error));
      return;
    }
    const result = await options.repository.addDeliveryEvidence(
      req.params.contractId,
      wallet,
      parsed.data
    );
    res.status(201).json({
      ...result.contract,
      onChainActionRequired: true,
      requiredInstruction: "deliver"
    });
  });

  app.post("/api/v1/contracts/:contractId/confirm-completion", async (req, res) => {
    const wallet = await requireWallet(req, res);
    if (!wallet) return;
    if (!uuidSchema.safeParse(req.params.contractId).success) {
      error(res, 400, "VALIDATION_ERROR", "Identifiant de contrat invalide.");
      return;
    }
    const contract = await options.repository.confirmCompletion(
      req.params.contractId,
      wallet
    );
    res.json({
      contractId: contract.id,
      status: contract.status,
      onChainActionRequired: true,
      requiredInstruction: "confirm_receipt",
      nextAction: "Soumettez la transaction confirm_receipt signée par l'acheteur, puis faites confirmer sa signature."
    });
  });

  app.post("/api/v1/contracts/:contractId/disputes", async (req, res) => {
    const wallet = await requireWallet(req, res);
    if (!wallet) return;
    if (!uuidSchema.safeParse(req.params.contractId).success) {
      error(res, 400, "VALIDATION_ERROR", "Identifiant de contrat invalide.");
      return;
    }
    const parsed = disputeSchema.safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Motif de litige invalide.", safeIssues(parsed.error));
      return;
    }
    const dispute = await options.repository.openDispute(
      req.params.contractId,
      wallet,
      parsed.data.reason,
      options.arbiterWallet
    );
    res.status(201).json({
      ...dispute,
      onChainActionRequired: true,
      requiredInstruction: "open_dispute"
    });
  });

  app.get("/api/v1/contracts/:contractId/disputes", async (req, res) => {
    const wallet = await requireWallet(req, res);
    if (!wallet) return;
    if (!uuidSchema.safeParse(req.params.contractId).success) {
      error(res, 400, "VALIDATION_ERROR", "Identifiant de contrat invalide.");
      return;
    }
    const contract = await partyContract(req, res, req.params.contractId, wallet);
    if (!contract) return;
    const dispute = await options.repository.getDisputeForContract(contract.id);
    if (!dispute) {
      error(res, 404, "DISPUTE_NOT_FOUND", "Aucun dossier de litige trouvé.");
      return;
    }
    const evidence = await options.repository.listEvidence(contract.id, dispute.id);
    res.json({ ...dispute, evidence });
  });

  app.post("/api/v1/disputes/:disputeId/evidence", async (req, res) => {
    const wallet = await requireWallet(req, res);
    if (!wallet) return;
    if (!uuidSchema.safeParse(req.params.disputeId).success) {
      error(res, 400, "VALIDATION_ERROR", "Identifiant de litige invalide.");
      return;
    }
    const parsed = evidenceSchema.safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Preuve invalide.", safeIssues(parsed.error));
      return;
    }
    const evidence = await options.repository.addDisputeEvidence(
      req.params.disputeId,
      wallet,
      parsed.data
    );
    res.status(201).json(evidence);
  });

  app.post("/api/v1/disputes/:disputeId/decision", async (req, res) => {
    const wallet = await requireWallet(req, res);
    if (!wallet) return;
    if (!uuidSchema.safeParse(req.params.disputeId).success) {
      error(res, 400, "VALIDATION_ERROR", "Identifiant de litige invalide.");
      return;
    }
    const parsed = decisionSchema.safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Décision invalide.", safeIssues(parsed.error));
      return;
    }
    let allocation: { buyerAmountMinor: string; sellerAmountMinor: string } | undefined;
    if (parsed.data.decision === "partial") {
      if (parsed.data.buyerAmountMinor === undefined
        || parsed.data.sellerAmountMinor === undefined) {
        error(res, 400, "VALIDATION_ERROR", "Les deux allocations sont requises pour une décision partielle.");
        return;
      }
      allocation = {
        buyerAmountMinor: parsed.data.buyerAmountMinor,
        sellerAmountMinor: parsed.data.sellerAmountMinor
      };
    }
    const dispute = await options.repository.decideDispute(
      req.params.disputeId,
      wallet,
      parsed.data.decision,
      allocation
    );
    res.json({
      ...dispute,
      onChainActionRequired: true,
      requiredInstruction: "decide",
      note: "La décision et les allocations restent en attente jusqu'à confirmation on-chain; aucun transfert n'est effectué."
    });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    const requestId = String(res.locals.requestId ?? "unknown");
    if (err instanceof RepositoryError) {
      const statuses = {
        NOT_FOUND: 404,
        FORBIDDEN: 403,
        INVALID_STATE: 409,
        DUPLICATE: 409,
        CONFLICT: 409
      } as const;
      error(res, statuses[err.code], err.code, err.message);
      return;
    }
    if (err instanceof AuthenticationError) {
      error(res, 401, err.code, err.message);
      return;
    }
    if (err instanceof SyntaxError && "body" in err) {
      error(res, 400, "INVALID_JSON", "Le corps JSON est invalide.");
      return;
    }
    if (err instanceof Error && err.message === "Origin not allowed") {
      error(res, 403, "CORS_ORIGIN_DENIED", "Origine non autorisée.");
      return;
    }
    if (
      typeof err === "object"
      && err !== null
      && "type" in err
      && err.type === "entity.too.large"
    ) {
      error(res, 413, "PAYLOAD_TOO_LARGE", "Le corps de la requête dépasse la taille maximale.");
      return;
    }
    logger.error({
      requestId,
      errorName: err instanceof Error ? err.name : "UnknownError",
      errorMessage: err instanceof Error ? err.message.slice(0, 300) : "Erreur inconnue."
    }, "Unhandled API request error");
    error(res, 500, "INTERNAL_ERROR", "Erreur interne du serveur.");
  });

  return app;
}
