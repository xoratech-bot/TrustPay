import {
  createHash,
  generateKeyPairSync,
  sign
} from "node:crypto";
import { describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import { WalletAuthService } from "./auth.js";

class AuthRepository {
  challenges = new Map<string, {
    wallet: string;
    message: string;
    expiresAt: Date;
    consumed: boolean;
  }>();
  sessions = new Map<string, { wallet: string; expiresAt: Date }>();

  async createAuthChallenge(wallet: string, message: string, expiresAt: Date) {
    const nonce = crypto.randomUUID();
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
    this.sessions.set(tokenHash.toString("hex"), { wallet, expiresAt });
  }

  async resolveSession(tokenHash: Buffer, now: Date) {
    const session = this.sessions.get(tokenHash.toString("hex"));
    return session && session.expiresAt > now ? session.wallet : undefined;
  }

  async revokeSession(tokenHash: Buffer) {
    this.sessions.delete(tokenHash.toString("hex"));
  }
}

describe("wallet challenge authentication", () => {
  it("verifies the wallet signature, issues an opaque session and rejects replay", async () => {
    const repository = new AuthRepository();
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const rawPublicKey = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
    const wallet = new PublicKey(rawPublicKey).toBase58();
    const service = new WalletAuthService(repository, "trustpay.test");
    const challenge = await service.createChallenge(wallet);
    const signature = sign(null, Buffer.from(challenge.message), privateKey).toString("base64");
    const session = await service.verifyChallenge(wallet, challenge.nonce, signature);

    expect(session.tokenType).toBe("Bearer");
    expect(session.accessToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await service.authenticate(`Bearer ${session.accessToken}`)).toBe(wallet);
    expect(repository.sessions.has(createHash("sha256").update(session.accessToken).digest("hex"))).toBe(true);

    await expect(
      service.verifyChallenge(wallet, challenge.nonce, signature)
    ).rejects.toMatchObject({ code: "INVALID_CHALLENGE" });
    await service.revoke(`Bearer ${session.accessToken}`);
    expect(await service.authenticate(`Bearer ${session.accessToken}`)).toBeUndefined();
  });

  it("rejects a signature from a different wallet", async () => {
    const repository = new AuthRepository();
    const first = generateKeyPairSync("ed25519");
    const second = generateKeyPairSync("ed25519");
    const wallet = new PublicKey(
      first.publicKey.export({ format: "der", type: "spki" }).subarray(-32)
    ).toBase58();
    const challenge = await new WalletAuthService(repository, "trustpay.test")
      .createChallenge(wallet);
    const invalidSignature = sign(null, Buffer.from(challenge.message), second.privateKey)
      .toString("base64");

    await expect(
      new WalletAuthService(repository, "trustpay.test")
        .verifyChallenge(wallet, challenge.nonce, invalidSignature)
    ).rejects.toMatchObject({ code: "INVALID_SIGNATURE" });
  });

  it("does not allow a challenge to be verified for a different wallet", async () => {
    const repository = new AuthRepository();
    const first = generateKeyPairSync("ed25519");
    const second = generateKeyPairSync("ed25519");
    const wallet = new PublicKey(
    first.publicKey.export({ format: "der", type: "spki" }).subarray(-32)
    ).toBase58();
    const otherWallet = new PublicKey(
    second.publicKey.export({ format: "der", type: "spki" }).subarray(-32)
    ).toBase58();
    const service = new WalletAuthService(repository, "trustpay.test");
    const challenge = await service.createChallenge(wallet);
    const signature = sign(null, Buffer.from(challenge.message), first.privateKey).toString("base64");

    await expect(service.verifyChallenge(otherWallet, challenge.nonce, signature))
    .rejects.toMatchObject({ code: "INVALID_CHALLENGE" });
    expect(repository.sessions.size).toBe(0);
  });

  it("rejects expired challenges", async () => {
    const repository = new AuthRepository();
    const { publicKey } = generateKeyPairSync("ed25519");
    const wallet = new PublicKey(
      publicKey.export({ format: "der", type: "spki" }).subarray(-32)
    ).toBase58();
    let now = new Date("2026-11-27T10:00:00.000Z");
    const service = new WalletAuthService(repository, "trustpay.test", () => now);
    const challenge = await service.createChallenge(wallet);
    now = new Date(Date.parse(challenge.expiresAt) + 1);
    await expect(service.verifyChallenge(wallet, challenge.nonce, "A".repeat(88)))
      .rejects.toMatchObject({ code: "INVALID_CHALLENGE" });
  });

  it("allows only one concurrent verification of a challenge", async () => {
    const repository = new AuthRepository();
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const wallet = new PublicKey(
      publicKey.export({ format: "der", type: "spki" }).subarray(-32)
    ).toBase58();
    const service = new WalletAuthService(repository, "trustpay.test");
    const challenge = await service.createChallenge(wallet);
    const signature = sign(null, Buffer.from(challenge.message), privateKey).toString("base64");

    const results = await Promise.allSettled([
      service.verifyChallenge(wallet, challenge.nonce, signature),
      service.verifyChallenge(wallet, challenge.nonce, signature)
    ]);

    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
    expect(repository.sessions.size).toBe(1);
  });

  it("rejects expired bearer sessions", async () => {
    const repository = new AuthRepository();
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const wallet = new PublicKey(
      publicKey.export({ format: "der", type: "spki" }).subarray(-32)
    ).toBase58();
    let now = new Date("2026-11-27T10:00:00.000Z");
    const service = new WalletAuthService(repository, "trustpay.test", () => now);
    const challenge = await service.createChallenge(wallet);
    const signature = sign(null, Buffer.from(challenge.message), privateKey).toString("base64");
    const session = await service.verifyChallenge(wallet, challenge.nonce, signature);

    now = new Date(session.expiresAt);
    expect(await service.authenticate(`Bearer ${session.accessToken}`)).toBeUndefined();
  });

  it("rejects malformed bearer tokens", async () => {
    const repository = new AuthRepository();
    const service = new WalletAuthService(repository, "trustpay.test");
    await expect(service.authenticate("Bearer not-a-session")).resolves.toBeUndefined();
    await expect(service.authenticate("Basic token")).resolves.toBeUndefined();
    await expect(service.revoke("Bearer not-a-session"))
      .rejects.toMatchObject({ code: "INVALID_TOKEN" });
  });
});
