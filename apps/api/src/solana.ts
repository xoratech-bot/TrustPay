import { Connection, PublicKey } from "@solana/web3.js";

export type VerificationResult =
  | { state: "confirmed" }
  | { state: "pending" }
  | { state: "failed"; reason: string };

export interface SignatureVerifier {
  verify(signature: string): Promise<VerificationResult>;
}

export class DevnetSignatureVerifier implements SignatureVerifier {
  constructor(private readonly connection: Connection) {}

  async verify(signature: string): Promise<VerificationResult> {
    try {
      const status = await this.connection.getSignatureStatus(signature, {
        searchTransactionHistory: true
      });
      const value = status.value;
      if (!value) return { state: "pending" };
      if (value.err) {
        return { state: "failed", reason: "La transaction Solana a échoué." };
      }
      if (value.confirmationStatus === "processed") return { state: "pending" };
      return { state: "confirmed" };
    } catch (error) {
      return {
        state: "failed",
        reason: error instanceof Error ? error.message : "Erreur RPC Solana."
      };
    }
  }
}

export function deriveEscrowAddress(
  programId: string,
  contractId: string,
  mintAddress: string
): string {
  const [address] = PublicKey.findProgramAddressSync(
    [Buffer.from("escrow"), Buffer.from(contractId), new PublicKey(mintAddress).toBuffer()],
    new PublicKey(programId)
  );
  return address.toBase58();
}
