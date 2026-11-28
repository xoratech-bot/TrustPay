import {
  createHash,
  createPublicKey,
  randomBytes,
  verify as verifySignature
} from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import type { TrustPayRepository } from "./repository.js";

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

export class AuthenticationError extends Error {
  constructor(
    readonly code: "INVALID_CHALLENGE" | "INVALID_SIGNATURE" | "INVALID_TOKEN",
    message: string
  ) {
    super(message);
    this.name = "AuthenticationError";
  }
}

export function verifyWalletSignature(
  walletAddress: string,
  message: string,
  signatureBase64: string
): boolean {
  try {
    if (!/^[A-Za-z0-9+/]{86}==$/.test(signatureBase64)) return false;
    const signature = Buffer.from(signatureBase64, "base64");
    if (signature.length !== 64 || signature.toString("base64") !== signatureBase64) {
      return false;
    }
    const publicKey = new PublicKey(walletAddress).toBuffer();
    const keyObject = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, publicKey]),
      format: "der",
      type: "spki"
    });
    return verifySignature(null, Buffer.from(message, "utf8"), keyObject, signature);
  } catch {
    return false;
  }
}

export type IssuedChallenge = {
  nonce: string;
  message: string;
  expiresAt: string;
};

export type IssuedSession = {
  accessToken: string;
  tokenType: "Bearer";
  expiresAt: string;
};

export class WalletAuthService {
  constructor(
    private readonly repository: Pick<
      TrustPayRepository,
      | "createAuthChallenge"
      | "getAuthChallenge"
      | "setAuthChallengeMessage"
      | "consumeAuthChallenge"
      | "createSession"
      | "resolveSession"
      | "revokeSession"
    >,
    private readonly domain: string,
    private readonly now: () => Date = () => new Date()
  ) {}

  async createChallenge(walletAddress: string): Promise<IssuedChallenge> {
    const wallet = new PublicKey(walletAddress).toBase58();
    const issuedAt = this.now();
    const expiresAt = new Date(issuedAt.getTime() + CHALLENGE_TTL_MS);
    const nonce = await this.repository.createAuthChallenge(
      wallet,
      "",
      expiresAt
    );
    const message = [
      "TrustPay wallet authentication",
      `Domain: ${this.domain}`,
      `Wallet: ${wallet}`,
      "Network: devnet",
      `Nonce: ${nonce}`,
      `Issued At: ${issuedAt.toISOString()}`,
      `Expiration Time: ${expiresAt.toISOString()}`
    ].join("\n");
    await this.repository.setAuthChallengeMessage(nonce, message);
    return { nonce, message, expiresAt: expiresAt.toISOString() };
  }

  async verifyChallenge(
    walletAddress: string,
    nonce: string,
    signatureBase64: string
  ): Promise<IssuedSession> {
    const wallet = new PublicKey(walletAddress).toBase58();
    const challenge = await this.repository.getAuthChallenge(nonce, wallet);
    if (!challenge || challenge.expiresAt.getTime() <= this.now().getTime()) {
      throw new AuthenticationError("INVALID_CHALLENGE", "Challenge absent ou expiré.");
    }

    const signature = this.decodeSignature(signatureBase64);
    const publicKey = new PublicKey(wallet).toBuffer();
    const keyObject = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, publicKey]),
      format: "der",
      type: "spki"
    });
    const valid = verifySignature(null, Buffer.from(challenge.message, "utf8"), keyObject, signature);
    if (!valid) {
      throw new AuthenticationError("INVALID_SIGNATURE", "Signature wallet invalide.");
    }

    const consumed = await this.repository.consumeAuthChallenge(nonce, wallet, this.now());
    if (consumed !== challenge.message) {
      throw new AuthenticationError("INVALID_CHALLENGE", "Challenge déjà utilisé ou expiré.");
    }

    const accessToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(this.now().getTime() + SESSION_TTL_MS);
    await this.repository.createSession(
      wallet,
      this.hashToken(accessToken),
      expiresAt
    );
    return { accessToken, tokenType: "Bearer", expiresAt: expiresAt.toISOString() };
  }

  async authenticate(authorization: string | undefined): Promise<string | undefined> {
    if (!authorization?.startsWith("Bearer ")) return undefined;
    const token = authorization.slice("Bearer ".length);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return undefined;
    return this.repository.resolveSession(this.hashToken(token), this.now());
  }

  async revoke(authorization: string | undefined): Promise<void> {
    if (!authorization?.startsWith("Bearer ")) {
      throw new AuthenticationError("INVALID_TOKEN", "Session absente.");
    }
    const token = authorization.slice("Bearer ".length);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new AuthenticationError("INVALID_TOKEN", "Session invalide.");
    }
    await this.repository.revokeSession(this.hashToken(token));
  }

  private decodeSignature(encoded: string): Buffer {
    if (!/^[A-Za-z0-9+/]{86}==$/.test(encoded)) {
      throw new AuthenticationError("INVALID_SIGNATURE", "Format de signature invalide.");
    }
    const signature = Buffer.from(encoded, "base64");
    if (signature.length !== 64 || signature.toString("base64") !== encoded) {
      throw new AuthenticationError("INVALID_SIGNATURE", "Format de signature invalide.");
    }
    return signature;
  }

  private hashToken(token: string): Buffer {
    return createHash("sha256").update(token, "utf8").digest();
  }
}
