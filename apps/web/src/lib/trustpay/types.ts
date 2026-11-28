/**
 * Types mirroring the shared contract described in the MAURA documentation
 * (section 9 & 10). Until /docs/openapi.yaml is published these are provisional;
 * the OpenAPI file from the backend is the source of truth once available.
 */

export const CONTRACT_STATUSES = [
  "DRAFT",
  "PENDING_ACCEPTANCE",
  "ACCEPTED",
  "FUNDED",
  "IN_PROGRESS",
  "DELIVERED",
  "DISPUTED",
  "RELEASED",
  "REFUNDED",
  "EXPIRED",
  "CANCELLED",
] as const;

export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export type PartyRole = "buyer" | "seller";
export type Perspective = PartyRole | "arbitrator";

export interface Party {
  displayName: string;
  /** Public Solana address. Never a private key. */
  walletAddress: string;
  initials: string;
}

export interface AcceptanceCriterion {
  id: string;
  label: string;
}

export interface Acceptance {
  partyWallet: string;
  acceptedVersion: number;
  reference: string;
  acceptedAt: string;
}

export interface Evidence {
  id: string;
  submittedBy: PartyRole;
  type: "document" | "message" | "report" | "link";
  title: string;
  contentHash: string;
  submittedAt: string;
}

export type DisputeOutcome = "RELEASE" | "REFUND" | "SPLIT";

export interface Dispute {
  id: string;
  reference: string;
  openedBy: PartyRole;
  reason: string;
  status: "OPEN" | "UNDER_REVIEW" | "DECIDED";
  arbitrator: { displayName: string; initials: string };
  decisionDueAt: string;
  decision?: DisputeOutcome;
  decidedAt?: string;
}

export interface AuditEvent {
  id: string;
  actor: string;
  action:
    | "CREATED"
    | "AMENDED"
    | "SENT"
    | "ACCEPTED"
    | "FUNDED"
    | "STARTED"
    | "DELIVERED"
    | "EVIDENCE_ADDED"
    | "DISPUTE_OPENED"
    | "RELEASED"
    | "REFUNDED"
    | "DECIDED"
    | "CANCELLED";
  label: string;
  detail?: string;
  timestamp: string;
}

export interface Contract {
  id: string;
  reference: string;
  title: string;
  description: string;
  /** Integer minor units as a string — never a float. */
  amountMinor: string;
  tokenSymbol: string;
  tokenDecimals: number;
  tokenMint: string;
  network: "devnet";
  dueAt: string;
  reviewDays: number;
  acceptanceCriteria: AcceptanceCriterion[];
  splitAllowed: boolean;
  refundConditions: string;
  version: number;
  status: ContractStatus;
  buyer: Party;
  seller: Party;
  creatorRole: PartyRole;
  escrowPda?: string;
  txSignatures: string[];
  slot?: number;
  acceptances: Acceptance[];
  evidence: Evidence[];
  dispute?: Dispute;
  events: AuditEvent[];
  createdAt: string;
  updatedAt: string;
}
