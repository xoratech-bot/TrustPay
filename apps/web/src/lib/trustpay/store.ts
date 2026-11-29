/**
 * Demo store (kept in this browser's local storage). Stands in for the /api/v1 client until
 * the backend is reachable. Every write it performs is a SIMULATION and is labeled
 * as such in the UI: nothing here touches Solana.
 */
import { useSyncExternalStore } from "react";
import { t } from "@/lib/i18n";
import { ME, SEED_CONTRACTS } from "./mock-data";
import { allowedActions, hasAccepted, nextStatus, type ContractAction } from "./rules";
import type {
  AuditEvent,
  Contract,
  DisputeOutcome,
  Evidence,
  Perspective,
  PartyRole,
} from "./types";

/** v2: seed copy is English. Older cached French demo data is ignored. */
const STORAGE_KEY = "trustpay-demo-contracts-v2";

function load(): Contract[] {
  if (typeof window === "undefined") return SEED_CONTRACTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Contract[];
  } catch {
    /* ignore corrupted demo storage */
  }
  return structuredClone(SEED_CONTRACTS);
}

let contracts: Contract[] = load();
const listeners = new Set<() => void>();
const emit = () => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(contracts));
  } catch {
    /* storage full or unavailable: the demo keeps working in memory */
  }
  listeners.forEach((l) => l());
};

/** Restores the original demo dataset. */
export function resetDemo() {
  contracts = structuredClone(SEED_CONTRACTS);
  emit();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const serverSnapshot = SEED_CONTRACTS;

export function useContracts(): Contract[] {
  return useSyncExternalStore(
    subscribe,
    () => contracts,
    () => serverSnapshot,
  );
}

export function useContract(id: string): Contract | undefined {
  const all = useContracts();
  return all.find((c) => c.id === id);
}

const nowIso = () => new Date().toISOString();
const rid = () => Math.random().toString(36).slice(2, 10);
const fakeHash = () => `${rid().slice(0, 4)}…${rid().slice(0, 4)}`;

function update(id: string, fn: (c: Contract) => Contract) {
  contracts = contracts.map((c) => (c.id === id ? fn(c) : c));
  emit();
}

function event(
  actor: string,
  action: AuditEvent["action"],
  label: string,
  detail?: string,
): AuditEvent {
  return { id: rid(), actor, action, label, timestamp: nowIso(), ...(detail ? { detail } : {}) };
}

function partyName(c: Contract, who: Perspective) {
  if (who === "arbitrator") return c.dispute?.arbitrator.displayName ?? t("Arbitrator", "Arbitre");
  return who === "buyer" ? c.buyer.displayName : c.seller.displayName;
}

function guard(c: Contract, who: Perspective, action: ContractAction) {
  if (!allowedActions(c, who).includes(action)) {
    throw new Error(
      t(
        "This action is not allowed for this status or role.",
        "Action non autorisée pour ce statut ou ce rôle.",
      ),
    );
  }
}

/** Simulated network latency so loading states are visible in the demo. */
const wait = (ms = 700) => new Promise((r) => setTimeout(r, ms));

export const demoApi = {
  async act(
    id: string,
    who: Perspective,
    action: ContractAction,
    payload?: { note?: string; reason?: string },
  ) {
    await wait();
    const c = contracts.find((x) => x.id === id);
    if (!c) throw new Error(t("Contract not found.", "Contrat introuvable."));
    guard(c, who, action);
    const actor = partyName(c, who);
    update(id, (cur) => {
      const next: Contract = { ...cur, updatedAt: nowIso() };
      switch (action) {
        case "SEND_FOR_ACCEPTANCE": {
          const creatorWallet =
            cur.creatorRole === "buyer" ? cur.buyer.walletAddress : cur.seller.walletAddress;
          next.acceptances = [
            ...cur.acceptances,
            {
              partyWallet: creatorWallet,
              acceptedVersion: cur.version,
              reference: fakeHash(),
              acceptedAt: nowIso(),
            },
          ];
          next.status = nextStatus(cur, action);
          next.events = [
            ...cur.events,
            event(
              actor,
              "SENT",
              t("Sent for acceptance", "Envoyé pour acceptation"),
              `${t("version", "version")} ${cur.version}`,
            ),
          ];
          break;
        }
        case "ACCEPT": {
          const wallet = who === "buyer" ? cur.buyer.walletAddress : cur.seller.walletAddress;
          const ref = cur.acceptances[0]?.reference ?? fakeHash();
          next.acceptances = [
            ...cur.acceptances,
            {
              partyWallet: wallet,
              acceptedVersion: cur.version,
              reference: ref,
              acceptedAt: nowIso(),
            },
          ];
          const both =
            hasAccepted(next, cur.buyer.walletAddress) &&
            hasAccepted(next, cur.seller.walletAddress);
          next.status = nextStatus(cur, action, both);
          next.events = [
            ...cur.events,
            event(
              actor,
              "ACCEPTED",
              both
                ? t(
                    `Version ${cur.version} accepted by both parties`,
                    `Version ${cur.version} acceptée par les deux parties`,
                  )
                : t(
                    `Version ${cur.version} accepted by ${actor}`,
                    `Version ${cur.version} acceptée par ${actor}`,
                  ),
              `${t("fingerprint", "empreinte")} ${ref}`,
            ),
          ];
          break;
        }
        case "FUND": {
          const sig = `SIM${rid().slice(0, 4)}…${rid().slice(0, 4)}`;
          next.status = nextStatus(cur, action);
          next.escrowPda = `SIMpda${rid().slice(0, 6)}`;
          next.txSignatures = [...cur.txSignatures, sig];
          next.events = [
            ...cur.events,
            event(
              actor,
              "FUNDED",
              t("Simulated escrow deposit (demo)", "Dépôt simulé dans l'escrow (démo)"),
              `sig ${sig} · ${t("no real transaction", "aucune transaction réelle")}`,
            ),
          ];
          break;
        }
        case "START":
          next.status = nextStatus(cur, action);
          next.events = [
            ...cur.events,
            event(actor, "STARTED", t("Execution started", "Exécution démarrée")),
          ];
          break;
        case "SUBMIT_DELIVERY": {
          next.status = nextStatus(cur, action);
          const ev: Evidence = {
            id: rid(),
            submittedBy: "seller",
            type: "document",
            title: payload?.note || t("Delivery statement", "Déclaration de livraison"),
            contentHash: fakeHash(),
            submittedAt: nowIso(),
          };
          next.evidence = [...cur.evidence, ev];
          next.events = [
            ...cur.events,
            event(
              actor,
              "DELIVERED",
              t("Delivery submitted by the seller", "Livraison soumise par le vendeur"),
              `${t("evidence", "preuve")} sha256 ${ev.contentHash}`,
            ),
          ];
          break;
        }
        case "CONFIRM_COMPLETION":
          next.status = nextStatus(cur, action);
          next.events = [
            ...cur.events,
            event(
              actor,
              "RELEASED",
              t(
                "Simulated release to the beneficiary (demo)",
                "Libération simulée au bénéficiaire (démo)",
              ),
              t("no real transaction", "aucune transaction réelle"),
            ),
          ];
          break;
        case "OPEN_DISPUTE": {
          next.status = nextStatus(cur, action);
          const ref = `LT-2026-${String(20 + contracts.length).padStart(4, "0")}`;
          next.dispute = {
            id: ref,
            reference: ref,
            openedBy: who as PartyRole,
            reason: payload?.reason || t("Reason not specified", "Motif non précisé"),
            status: "OPEN",
            arbitrator: { displayName: "M. Sossou", initials: "MS" },
            decisionDueAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
          };
          next.events = [
            ...cur.events,
            event(
              actor,
              "DISPUTE_OPENED",
              t("Dispute opened — funds frozen", "Litige ouvert — fonds gelés"),
              ref,
            ),
          ];
          break;
        }
        case "CANCEL":
          next.status = nextStatus(cur, action);
          next.events = [
            ...cur.events,
            event(
              actor,
              "CANCELLED",
              t("Contract cancelled", "Contrat annulé"),
              t("no funds committed", "aucun fonds engagé"),
            ),
          ];
          break;
        default:
          break;
      }
      return next;
    });
  },

  async addEvidence(id: string, who: PartyRole, title: string) {
    await wait(500);
    const c = contracts.find((x) => x.id === id);
    if (!c) throw new Error(t("Contract not found.", "Contrat introuvable."));
    guard(c, who, "ADD_EVIDENCE");
    const ev: Evidence = {
      id: rid(),
      submittedBy: who,
      type: "document",
      title,
      contentHash: fakeHash(),
      submittedAt: nowIso(),
    };
    update(id, (cur) => ({
      ...cur,
      evidence: [...cur.evidence, ev],
      events: [
        ...cur.events,
        event(
          partyName(cur, who),
          "EVIDENCE_ADDED",
          t("Evidence added", "Preuve ajoutée"),
          `sha256 ${ev.contentHash}`,
        ),
      ],
    }));
  },

  async decide(id: string, outcome: DisputeOutcome) {
    await wait();
    const c = contracts.find((x) => x.id === id);
    if (!c || !c.dispute) throw new Error(t("Dispute not found.", "Litige introuvable."));
    guard(c, "arbitrator", "DECIDE");
    if (outcome === "SPLIT" && !c.splitAllowed)
      throw new Error(
        t(
          "A split is not provided for in this contract.",
          "Le partage n'est pas prévu par ce contrat.",
        ),
      );
    const labels: Record<DisputeOutcome, string> = {
      RELEASE: t(
        "Decision: release to the seller (demo)",
        "Décision : libération au vendeur (démo)",
      ),
      REFUND: t(
        "Decision: refund to the buyer (demo)",
        "Décision : remboursement à l'acheteur (démo)",
      ),
      SPLIT: t("Decision: split of the funds (demo)", "Décision : partage des fonds (démo)"),
    };
    update(id, (cur) => ({
      ...cur,
      status: outcome === "REFUND" ? "REFUNDED" : "RELEASED",
      dispute: { ...cur.dispute!, status: "DECIDED", decision: outcome, decidedAt: nowIso() },
      events: [
        ...cur.events,
        event(
          cur.dispute!.arbitrator.displayName,
          "DECIDED",
          labels[outcome],
          t(
            "simulated execution, no real transaction",
            "exécution simulée, aucune transaction réelle",
          ),
        ),
      ],
      updatedAt: nowIso(),
    }));
  },

  async create(
    input: Omit<
      Contract,
      | "id"
      | "reference"
      | "events"
      | "acceptances"
      | "evidence"
      | "txSignatures"
      | "status"
      | "version"
      | "createdAt"
      | "updatedAt"
    >,
  ) {
    await wait();
    const n = 160 + contracts.length;
    const ref = `TP-2026-${String(n).padStart(4, "0")}`;
    const c: Contract = {
      ...input,
      id: ref,
      reference: ref,
      status: "DRAFT",
      version: 1,
      txSignatures: [],
      acceptances: [],
      evidence: [],
      events: [event(ME.displayName, "CREATED", t("Draft created", "Brouillon créé"))],
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    contracts = [c, ...contracts];
    emit();
    return c;
  },
};

/** The current user's role in a contract (the demo user is always Ama Koffi). */
export function myRole(c: Contract): PartyRole {
  return c.buyer.walletAddress === ME.walletAddress ? "buyer" : "seller";
}
export function counterparty(c: Contract) {
  return myRole(c) === "buyer" ? c.seller : c.buyer;
}
