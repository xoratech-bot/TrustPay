import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptContract,
  createContract,
  getApiHealth,
  TrustPayApiError,
  type CreateContractInput,
} from "@/lib/trustpay/api";

const createInput: CreateContractInput = {
  title: "Website delivery",
  description: "Deliver the agreed website build.",
  amountMinor: "2500000",
  tokenMint: "So11111111111111111111111111111111111111112",
  dueAt: "2027-01-01T00:00:00.000Z",
  acceptanceCriteria: "The production website loads and passes review.",
  buyerWallet: "BuyerWallet111111111111111111111111111111",
  sellerWallet: "SellerWallet1111111111111111111111111111",
};

describe("TrustPay API client", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("uses the documented health endpoint without authentication", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "ok",
          network: "devnet",
          timestamp: "2026-11-28T00:00:00.000Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(getApiHealth()).resolves.toMatchObject({ status: "ok", network: "devnet" });
    expect(fetch).toHaveBeenCalledWith(
      "http://127.0.0.1:3001/api/v1/health",
      expect.objectContaining({ method: "GET" }),
    );
    expect(new Headers(vi.mocked(fetch).mock.calls[0]?.[1]?.headers).has("Authorization")).toBe(
      false,
    );
  });

  it("sends authenticated acceptance with the canonical request body", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ id: "contract-id" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await acceptContract("opaque-session-token", "contract-id", {
      acceptedVersion: 1,
      termsHash: `sha256:${"a".repeat(64)}`,
      signature: "A".repeat(88),
    });

    const [url, options] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe("http://127.0.0.1:3001/api/v1/contracts/contract-id/accept");
    const headers = new Headers(options?.headers);
    expect(headers.get("Authorization")).toBe("Bearer opaque-session-token");
    expect(headers.get("Idempotency-Key")).toMatch(/^[A-Za-z0-9-]{36}$/);
    expect(JSON.parse(String(options?.body))).toEqual({
      acceptedVersion: 1,
      termsHash: `sha256:${"a".repeat(64)}`,
      signature: "A".repeat(88),
    });
  });

  it("surfaces API error codes and request IDs instead of returning demo-shaped data", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "INVALID_STATE",
            message: "Invalid contract state.",
            details: [],
            requestId: "request-123",
          },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(createContract("session", createInput)).rejects.toMatchObject<
      Partial<TrustPayApiError>
    >({
      name: "TrustPayApiError",
      status: 409,
      code: "INVALID_STATE",
      requestId: "request-123",
      message: "Invalid contract state.",
    });
  });

  it("treats malformed successful responses as errors", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("{", { status: 200 }));
    await expect(getApiHealth()).rejects.toThrow("invalid JSON response");
  });

  it("surfaces unconfirmed transaction responses as pending errors", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "TRANSACTION_PENDING",
            message: "Transaction is not confirmed.",
            details: [],
            requestId: "request-pending",
          },
        }),
        { status: 202, headers: { "Content-Type": "application/json", "Retry-After": "2" } },
      ),
    );

    await expect(getApiHealth()).rejects.toMatchObject({
      name: "TrustPayApiError",
      status: 202,
      code: "TRANSACTION_PENDING",
      requestId: "request-pending",
    });
  });
});
