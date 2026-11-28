export type ContractStatus =
  | "DRAFT"
  | "PENDING_ACCEPTANCE"
  | "ACCEPTED"
  | "FUNDED"
  | "IN_PROGRESS"
  | "DELIVERED"
  | "DISPUTED"
  | "RELEASED"
  | "REFUNDED"
  | "EXPIRED"
  | "CONFIRMED"
  | "AWAITING_CLAIMS"
  | "PARTIALLY_SETTLED"
  | "SETTLED"
  | "CANCELLED";

export interface CreateContractInput {
  title: string;
  description: string;
  amountMinor: string;
  tokenMint: string;
  dueAt: string;
  acceptanceCriteria: string;
  buyerWallet: string;
  sellerWallet: string;
}

export interface Contract {
  id: string;
  creatorId: string;
  buyerWallet: string;
  sellerWallet: string;
  title: string;
  description: string;
  amountMinor: string;
  tokenMint: string;
  network: "devnet";
  dueAt: string;
  acceptanceCriteria: string;
  version: number;
  status: ContractStatus;
  escrowPda: string | null;
  txSignatures: string[];
  termsHash?: string | null;
  reviewPeriodSecs?: number;
  disputeTimeoutSecs?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    details: unknown[];
    requestId: string;
  };
}
