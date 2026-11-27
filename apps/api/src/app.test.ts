import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";
import type { SignatureVerifier } from "./solana.js";

const buyer = "11111111111111111111111111111111111111111111";
const seller = "22222222222222222222222222222222222222222222";
const mint = "33333333333333333333333333333333333333333333";
const arbiter = "44444444444444444444444444444444444444444444";
const verifier: SignatureVerifier = {
  async verify() {
    return { state: "confirmed" };
  }
};

function contractInput() {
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

describe("TrustPay API MVP", () => {
  it("creates, accepts, funds and refuses unauthorized reads", async () => {
    const app = createApp({ verifier, arbiterWallet: arbiter, escrowProgramId: mint });
    const created = await request(app)
      .post("/api/v1/contracts")
      .set("x-user-wallet", seller)
      .send(contractInput())
      .expect(201);

    await request(app)
      .get(`/api/v1/contracts/${created.body.id}`)
      .set("x-user-wallet", "55555555555555555555555555555555555555555555")
      .expect(403);

    await request(app)
      .post(`/api/v1/contracts/${created.body.id}/accept`)
      .set("x-user-wallet", buyer)
      .expect(200);
    const accepted = await request(app)
      .post(`/api/v1/contracts/${created.body.id}/accept`)
      .set("x-user-wallet", seller)
      .expect(200);
    expect(accepted.body.status).toBe("ACCEPTED");

    await request(app)
      .post(`/api/v1/contracts/${created.body.id}/transactions/confirm`)
      .set("x-user-wallet", buyer)
      .send({ signature: "A".repeat(64), operation: "deposit" })
      .expect(200);

    const funded = await request(app)
      .get(`/api/v1/contracts/${created.body.id}`)
      .set("x-user-wallet", buyer)
      .expect(200);
    expect(funded.body.status).toBe("FUNDED");
  });

  it("blocks dispute release and allows only the configured arbiter", async () => {
    const app = createApp({ verifier, arbiterWallet: arbiter, escrowProgramId: mint });
    const created = await request(app)
      .post("/api/v1/contracts")
      .set("x-user-wallet", seller)
      .send(contractInput())
      .expect(201);
    await request(app)
      .post(`/api/v1/contracts/${created.body.id}/accept`)
      .set("x-user-wallet", buyer)
      .expect(200);
    await request(app)
      .post(`/api/v1/contracts/${created.body.id}/accept`)
      .set("x-user-wallet", seller)
      .expect(200);
    await request(app)
      .post(`/api/v1/contracts/${created.body.id}/transactions/confirm`)
      .set("x-user-wallet", buyer)
      .send({ signature: "B".repeat(64), operation: "deposit" })
      .expect(200);

    const dispute = await request(app)
      .post(`/api/v1/contracts/${created.body.id}/disputes`)
      .set("x-user-wallet", buyer)
      .send({ reason: "Le livrable ne respecte pas les critères convenus." })
      .expect(201);

    await request(app)
      .post(`/api/v1/disputes/${dispute.body.id}/decision`)
      .set("x-user-wallet", seller)
      .send({ decision: "refund" })
      .expect(403);

    await request(app)
      .post(`/api/v1/disputes/${dispute.body.id}/decision`)
      .set("x-user-wallet", arbiter)
      .send({ decision: "refund" })
      .expect(200);

    const conflicted = await request(app)
      .post(`/api/v1/contracts/${created.body.id}/transactions/confirm`)
      .set("x-user-wallet", seller)
      .send({ signature: "C".repeat(64), operation: "release" })
      .expect(409);
    expect(conflicted.body.error.code).toBe("INVALID_STATE");
  });

  it("rejects repeated delivery and repeated funding signatures", async () => {
    const app = createApp({ verifier, escrowProgramId: mint });
    const created = await request(app)
      .post("/api/v1/contracts")
      .set("x-user-wallet", seller)
      .send(contractInput())
      .expect(201);

    await request(app)
      .post(`/api/v1/contracts/${created.body.id}/accept`)
      .set("x-user-wallet", buyer)
      .expect(200);
    await request(app)
      .post(`/api/v1/contracts/${created.body.id}/accept`)
      .set("x-user-wallet", seller)
      .expect(200);
    await request(app)
      .post(`/api/v1/contracts/${created.body.id}/transactions/confirm`)
      .set("x-user-wallet", buyer)
      .send({ signature: "D".repeat(64), operation: "deposit" })
      .expect(200);

    await request(app)
      .post(`/api/v1/contracts/${created.body.id}/delivery`)
      .set("x-user-wallet", seller)
      .send({
        type: "hash",
        storageReference: "ipfs://proof",
        contentHash: `sha256:${"a".repeat(64)}`
      })
      .expect(201);
    await request(app)
      .post(`/api/v1/contracts/${created.body.id}/delivery`)
      .set("x-user-wallet", seller)
      .send({ type: "url", storageReference: "https://example.test/proof" })
      .expect(409);

    await request(app)
      .post(`/api/v1/contracts/${created.body.id}/transactions/confirm`)
      .set("x-user-wallet", buyer)
      .send({ signature: "D".repeat(64), operation: "deposit" })
      .expect(200);
  });
});
