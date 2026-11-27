import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Contract } from "@trustpay/shared";
import { ContractStore } from "./store.js";
import type { SignatureVerifier } from "./solana.js";

const publicKeySchema = z.string().min(32).max(44).regex(/^[1-9A-HJ-NP-Za-km-z]+$/);
const minorAmountSchema = z.string().regex(/^[1-9][0-9]*$/);

const createSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(5000),
  amountMinor: minorAmountSchema,
  tokenMint: publicKeySchema,
  dueAt: z.string().datetime({ offset: true }),
  acceptanceCriteria: z.string().trim().min(10).max(5000),
  buyerWallet: publicKeySchema,
  sellerWallet: publicKeySchema
});

const confirmSchema = z.object({
  signature: z.string().min(64).max(128),
  operation: z.enum(["deposit", "release", "refund"]),
  escrowPda: publicKeySchema.optional()
});

export interface AppOptions {
  store?: ContractStore;
  verifier?: SignatureVerifier;
  escrowProgramId?: string;
  arbiterWallet?: string;
}

export function createApp(options: AppOptions = {}) {
  const app = express();
  const store = options.store ?? new ContractStore();
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  app.use((req, res, next) => {
    (res.locals as { requestId: string }).requestId = randomUUID();
    res.setHeader("x-request-id", res.locals.requestId);
    next();
  });

  app.get("/api/v1/health", (_req, res) => {
    res.json({ status: "ok", network: "devnet", timestamp: new Date().toISOString() });
  });

  function wallet(req: Request): string | undefined {
    return req.header("x-user-wallet")?.trim();
  }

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

  function partyContract(req: Request, res: Response, id: string): Contract | undefined {
    const currentWallet = wallet(req);
    const contract = store.get(id);
    if (!contract) {
      error(res, 404, "CONTRACT_NOT_FOUND", "Contrat introuvable.");
      return undefined;
    }
    if (!currentWallet || !store.isParty(contract, currentWallet)) {
      error(res, 403, "FORBIDDEN", "Vous n'êtes pas autorisé à accéder à ce contrat.");
      return undefined;
    }
    return contract;
  }

  app.post("/api/v1/contracts", (req, res) => {
    const currentWallet = wallet(req);
    if (!currentWallet || !publicKeySchema.safeParse(currentWallet).success) {
      error(res, 401, "UNAUTHORIZED", "En-tête x-user-wallet requis.");
      return;
    }
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Entrée de contrat invalide.", parsed.error.issues);
      return;
    }
    if (parsed.data.buyerWallet === parsed.data.sellerWallet) {
      error(res, 400, "VALIDATION_ERROR", "Acheteur et vendeur doivent être différents.");
      return;
    }
    const contract = store.create(parsed.data, currentWallet);
    res.status(201).json(contract);
  });

  app.get("/api/v1/contracts", (req, res) => {
    const currentWallet = wallet(req);
    if (!currentWallet) {
      error(res, 401, "UNAUTHORIZED", "En-tête x-user-wallet requis.");
      return;
    }
    res.json(store.list(currentWallet));
  });

  app.get("/api/v1/contracts/:contractId", (req, res) => {
    const contract = partyContract(req, res, req.params.contractId);
    if (contract) res.json(contract);
  });

  app.post("/api/v1/contracts/:contractId/accept", (req, res) => {
    const contract = partyContract(req, res, req.params.contractId);
    if (!contract) return;
    if (contract.status !== "DRAFT" && contract.status !== "PENDING_ACCEPTANCE") {
      error(res, 409, "INVALID_STATE", "Le contrat ne peut plus être accepté.");
      return;
    }
    const accepted = store.accepted.get(contract.id)!;
    accepted.add(wallet(req)!);
    if (accepted.size >= 2) {
      store.setStatus(contract, "ACCEPTED");
    } else {
      store.setStatus(contract, "PENDING_ACCEPTANCE");
    }
    res.json(contract);
  });

  app.post("/api/v1/contracts/:contractId/funding-intent", (req, res) => {
    const contract = partyContract(req, res, req.params.contractId);
    if (!contract) return;
    if (contract.status !== "ACCEPTED") {
      error(res, 409, "INVALID_STATE", "Les deux parties doivent accepter avant le financement.");
      return;
    }
    if (wallet(req) !== contract.buyerWallet) {
      error(res, 403, "FORBIDDEN", "Seul l'acheteur peut financer le contrat.");
      return;
    }
    if (!options.escrowProgramId) {
      error(res, 503, "ESCROW_NOT_CONFIGURED", "Le programme escrow n'est pas configuré.");
      return;
    }
    res.json({
      network: "devnet",
      contractId: contract.id,
      programId: options.escrowProgramId,
      escrowPda: null,
      mint: contract.tokenMint,
      amountMinor: contract.amountMinor,
      message: "Construisez une instruction on-chain escrow::deposit avec ces paramètres."
    });
  });

  app.post("/api/v1/contracts/:contractId/transactions/confirm", async (req, res) => {
    const contract = partyContract(req, res, req.params.contractId);
    if (!contract) return;
    const parsed = confirmSchema.safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Confirmation invalide.", parsed.error.issues);
      return;
    }
    if (!options.verifier) {
      error(res, 503, "RPC_NOT_CONFIGURED", "Le vérificateur Solana n'est pas configuré.");
      return;
    }

    const added = store.addSignature(contract, parsed.data.signature);
    if (!added) {
      res.json(contract);
      return;
    }

    const verification = await options.verifier.verify(parsed.data.signature);
    if (verification.state === "pending") {
      error(res, 202, "TRANSACTION_PENDING", "Transaction Solana en attente de confirmation.");
      return;
    }
    if (verification.state === "failed") {
      error(res, 422, "TRANSACTION_FAILED", "Signature Solana non confirmée.", [
        verification.reason
      ]);
      return;
    }
    if (parsed.data.operation === "deposit" && contract.status === "ACCEPTED") {
      store.setStatus(contract, "FUNDED");
    } else if (
      parsed.data.operation === "release"
      && contract.status === "DELIVERED"
      && store.confirmedCompletion.get(contract.id)
    ) {
      store.setStatus(contract, "RELEASED");
    } else if (parsed.data.operation === "refund" && contract.status === "DISPUTED") {
      store.setStatus(contract, "REFUNDED");
    } else {
      error(res, 409, "INVALID_STATE", "La signature ne correspond pas à une transition valide.");
      return;
    }
    res.json(contract);
  });

  app.post("/api/v1/contracts/:contractId/delivery", (req, res) => {
    const contract = partyContract(req, res, req.params.contractId);
    if (!contract) return;
    if (wallet(req) !== contract.sellerWallet) {
      error(res, 403, "FORBIDDEN", "Seul le vendeur peut déclarer la livraison.");
      return;
    }
    if (contract.status !== "FUNDED" && contract.status !== "IN_PROGRESS") {
      error(res, 409, "INVALID_STATE", "Le contrat n'est pas dans une période d'exécution valide.");
      return;
    }
    const parsed = z.object({
      type: z.enum(["url", "hash", "document"]),
      storageReference: z.string().trim().min(1).max(2048),
      contentHash: z.string().regex(/^sha256:[a-fA-F0-9]{64}$/).optional()
    }).safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Preuve de livraison invalide.", parsed.error.issues);
      return;
    }
    store.evidence.get(contract.id)!.push({
      id: randomUUID(),
      submittedBy: wallet(req),
      submittedAt: new Date().toISOString(),
      ...parsed.data
    });
    store.setStatus(contract, "DELIVERED");
    res.status(201).json(contract);
  });

  app.post("/api/v1/contracts/:contractId/confirm-completion", (req, res) => {
    const contract = partyContract(req, res, req.params.contractId);
    if (!contract) return;
    if (wallet(req) !== contract.buyerWallet) {
      error(res, 403, "FORBIDDEN", "Seul l'acheteur peut confirmer l'exécution.");
      return;
    }
    if (contract.status !== "DELIVERED") {
      error(res, 409, "INVALID_STATE", "Une livraison doit d'abord être déclarée.");
      return;
    }
    store.confirmedCompletion.set(contract.id, true);
    res.json({
      contractId: contract.id,
      nextAction: "Soumettez ensuite une signature de libération vérifiée.",
      status: contract.status
    });
  });

  app.post("/api/v1/contracts/:contractId/disputes", (req, res) => {
    const contract = partyContract(req, res, req.params.contractId);
    if (!contract) return;
    if (contract.status === "DISPUTED" || contract.status === "RELEASED" || contract.status === "REFUNDED") {
      error(res, 409, "INVALID_STATE", "Le litige ne peut pas être ouvert dans cet état.");
      return;
    }
    const parsed = z.object({ reason: z.string().trim().min(10).max(5000) }).safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Motif de litige invalide.", parsed.error.issues);
      return;
    }
    const disputeId = randomUUID();
    store.setStatus(contract, "DISPUTED");
    store.disputes.set(disputeId, {
      id: disputeId,
      contractId: contract.id,
      openedBy: wallet(req),
      reason: parsed.data.reason,
      status: "OPEN",
      assignedArbitrator: options.arbiterWallet ?? null,
      decision: null,
      decidedAt: null
    });
    res.status(201).json(store.disputes.get(disputeId));
  });

  app.get("/api/v1/contracts/:contractId/disputes", (req, res) => {
    const contract = partyContract(req, res, req.params.contractId);
    if (!contract) return;
    const dispute = [...store.disputes.values()].find(item => item.contractId === contract.id);
    if (!dispute) {
      error(res, 404, "DISPUTE_NOT_FOUND", "Aucun dossier de litige trouvé.");
      return;
    }
    res.json(dispute);
  });

  app.post("/api/v1/disputes/:disputeId/evidence", (req, res) => {
    const dispute = store.disputes.get(req.params.disputeId);
    if (!dispute) {
      error(res, 404, "DISPUTE_NOT_FOUND", "Dossier de litige introuvable.");
      return;
    }
    const contract = store.get(String(dispute.contractId));
    if (!contract) {
      error(res, 404, "CONTRACT_NOT_FOUND", "Contrat introuvable.");
      return;
    }
    if (!partyContract(req, res, contract.id)) return;
    const parsed = z.object({
      type: z.enum(["url", "hash", "document"]),
      storageReference: z.string().trim().min(1).max(2048),
      contentHash: z.string().regex(/^sha256:[a-fA-F0-9]{64}$/).optional()
    }).safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Preuve invalide.", parsed.error.issues);
      return;
    }
    const evidence = {
      id: randomUUID(),
      disputeId: dispute.id,
      submittedBy: wallet(req),
      submittedAt: new Date().toISOString(),
      ...parsed.data
    };
    store.evidence.get(contract.id)!.push(evidence);
    res.status(201).json(evidence);
  });

  app.post("/api/v1/disputes/:disputeId/decision", (req, res) => {
    const dispute = store.disputes.get(req.params.disputeId);
    if (!dispute) {
      error(res, 404, "DISPUTE_NOT_FOUND", "Dossier de litige introuvable.");
      return;
    }
    if (!options.arbiterWallet || wallet(req) !== options.arbiterWallet) {
      error(res, 403, "ARBITER_UNAUTHORIZED", "Seul l'arbitre configuré peut décider.");
      return;
    }
    const parsed = z.object({
      decision: z.enum(["release", "refund", "partial"]),
      sellerMinor: z.string().regex(/^[0-9]+$/).optional(),
      buyerMinor: z.string().regex(/^[0-9]+$/).optional()
    }).safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "VALIDATION_ERROR", "Décision invalide.", parsed.error.issues);
      return;
    }
    if (parsed.data.decision === "partial") {
      const contract = store.get(String(dispute.contractId));
      if (!contract) {
        error(res, 404, "CONTRACT_NOT_FOUND", "Contrat introuvable.");
        return;
      }
      const seller = parsed.data.sellerMinor ?? "0";
      const buyer = parsed.data.buyerMinor ?? "0";
      if ((BigInt(seller) + BigInt(buyer)).toString() !== contract.amountMinor) {
        error(res, 400, "VALIDATION_ERROR", "Le partage doit couvrir exactement amountMinor.");
        return;
      }
    }
    dispute.status = "DECIDED";
    dispute.decision = parsed.data.decision;
    dispute.decidedAt = new Date().toISOString();
    res.json(dispute);
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : "Erreur interne.";
    error(res, 500, "INTERNAL_ERROR", message);
  });

  return app;
}
