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

export interface ApiContract {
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

export interface ApiEvidence {
  id?: string;
  type: "url" | "hash" | "document";
  storageReference: string;
  contentHash?: string | null;
}

export interface ApiEvent {
  id?: string;
  actorWallet?: string;
  action?: string;
  metadata?: Record<string, unknown>;
  createdAt?: string;
}

export interface ApiContractDetails extends ApiContract {
  events: ApiEvent[];
  evidence: ApiEvidence[];
}

export interface ApiDispute {
  id: string;
  contractId: string;
  openedBy: string;
  reason: string;
  status: "OPEN" | "DECIDED" | "EXPIRED";
  assignedArbitrator: string | null;
  decision: "release" | "refund" | "partial" | null;
  decidedAt: string | null;
  buyerAmountMinor: string | null;
  sellerAmountMinor: string | null;
  evidence?: ApiEvidence[];
  onChainActionRequired?: true;
  requiredInstruction?: "open_dispute" | "decide";
  note?: string;
}

export interface FundingIntent {
  network: "devnet";
  contractId: string;
  contractIdBytes: string;
  programId: string;
  escrowPda: string;
  mint: string;
  amountMinor: string;
  tokenProgram: string;
  associatedTokenProgram: string;
  escrowTokenAccount: string;
  depositorTokenAccount: string;
  payer: string;
  depositor: string;
  beneficiary: string;
  arbitrator: string | null;
  requiredInstructions: ("initialize" | "deposit")[];
  note: string;
}

export interface CreateContractInput {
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
}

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

export class TrustPayApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "TrustPayApiError";
  }
}

const API_BASE_URL = (import.meta.env["VITE_TRUSTPAY_API_URL"] || "http://127.0.0.1:3001").replace(
  /\/+$/,
  "",
);

async function request<T>(
  path: string,
  options: {
    method?: "GET" | "POST";
    token?: string;
    body?: unknown;
    idempotencyKey?: string;
  } = {},
): Promise<T> {
  const headers = new Headers({ Accept: "application/json" });
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (options.token) headers.set("Authorization", `Bearer ${options.token}`);
  if (options.idempotencyKey) headers.set("Idempotency-Key", options.idempotencyKey);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });

  if (response.status === 204) return undefined as T;

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (response.ok) {
      throw new TrustPayApiError(
        "TrustPay API returned an invalid JSON response.",
        response.status,
      );
    }
  }
  const errorEnvelope =
    payload && typeof payload === "object" && "error" in payload
      ? (payload as { error?: { code?: string; message?: string; requestId?: string } }).error
      : undefined;
  if (!response.ok || (response.status === 202 && errorEnvelope)) {
    throw new TrustPayApiError(
      errorEnvelope?.message ?? `TrustPay API request failed with status ${response.status}.`,
      response.status,
      errorEnvelope?.code,
      errorEnvelope?.requestId,
    );
  }
  if (payload === undefined) {
    throw new TrustPayApiError("TrustPay API returned an empty response.", response.status);
  }
  return payload as T;
}

function idempotencyKey(): string {
  return crypto.randomUUID();
}

export interface AuthChallenge {
  nonce: string;
  message: string;
  expiresAt: string;
}

export interface AuthSession {
  accessToken: string;
  tokenType: "Bearer";
  expiresAt: string;
}

export function getApiHealth() {
  return request<{ status: "ok"; network: "devnet"; timestamp: string }>("/api/v1/health");
}

export function createAuthChallenge(walletAddress: string) {
  return request<AuthChallenge>("/api/v1/auth/challenge", {
    method: "POST",
    body: { walletAddress },
  });
}

export function verifyAuthChallenge(input: {
  walletAddress: string;
  nonce: string;
  signature: string;
}) {
  return request<AuthSession>("/api/v1/auth/verify", { method: "POST", body: input });
}

export function revokeSession(token: string) {
  return request<void>("/api/v1/auth/logout", { method: "POST", token });
}

export function listContracts(token: string) {
  return request<ApiContract[]>("/api/v1/contracts", { token });
}

export function createContract(token: string, input: CreateContractInput) {
  return request<ApiContract>("/api/v1/contracts", {
    method: "POST",
    token,
    body: input,
    idempotencyKey: idempotencyKey(),
  });
}

export function getContract(token: string, contractId: string) {
  return request<ApiContractDetails>(`/api/v1/contracts/${encodeURIComponent(contractId)}`, {
    token,
  });
}

export function acceptContract(
  token: string,
  contractId: string,
  input: { acceptedVersion: number; termsHash: string; signature: string },
) {
  return request<ApiContract>(`/api/v1/contracts/${encodeURIComponent(contractId)}/accept`, {
    method: "POST",
    token,
    body: input,
    idempotencyKey: idempotencyKey(),
  });
}

export function getFundingIntent(token: string, contractId: string) {
  return request<FundingIntent>(
    `/api/v1/contracts/${encodeURIComponent(contractId)}/funding-intent`,
    {
      method: "POST",
      token,
    },
  );
}

export function confirmTransaction(
  token: string,
  contractId: string,
  input: { signature: string; operation: TransactionOperation; escrowPda?: string },
) {
  return request<ApiContract>(
    `/api/v1/contracts/${encodeURIComponent(contractId)}/transactions/confirm`,
    {
      method: "POST",
      token,
      body: input,
    },
  );
}

export function submitDeliveryEvidence(token: string, contractId: string, evidence: ApiEvidence) {
  return request<ApiContract & { onChainActionRequired: true; requiredInstruction: "deliver" }>(
    `/api/v1/contracts/${encodeURIComponent(contractId)}/delivery`,
    { method: "POST", token, body: evidence },
  );
}

export function confirmCompletion(token: string, contractId: string) {
  return request<{
    contractId: string;
    status: ContractStatus;
    onChainActionRequired: true;
    requiredInstruction: "confirm_receipt";
    nextAction: string;
  }>(`/api/v1/contracts/${encodeURIComponent(contractId)}/confirm-completion`, {
    method: "POST",
    token,
  });
}

export function getContractDispute(token: string, contractId: string) {
  return request<ApiDispute & { evidence: ApiEvidence[] }>(
    `/api/v1/contracts/${encodeURIComponent(contractId)}/disputes`,
    { token },
  );
}

export function openDispute(token: string, contractId: string, reason: string) {
  return request<ApiDispute>(`/api/v1/contracts/${encodeURIComponent(contractId)}/disputes`, {
    method: "POST",
    token,
    body: { reason },
  });
}

export function submitDisputeEvidence(token: string, disputeId: string, evidence: ApiEvidence) {
  return request<ApiEvidence>(`/api/v1/disputes/${encodeURIComponent(disputeId)}/evidence`, {
    method: "POST",
    token,
    body: evidence,
  });
}

export type DisputeDecisionInput =
  | { decision: "release" | "refund" }
  | { decision: "partial"; buyerAmountMinor: string; sellerAmountMinor: string };

export function recordDisputeDecision(
  token: string,
  disputeId: string,
  input: DisputeDecisionInput,
) {
  return request<ApiDispute>(`/api/v1/disputes/${encodeURIComponent(disputeId)}/decision`, {
    method: "POST",
    token,
    body: input,
  });
}
