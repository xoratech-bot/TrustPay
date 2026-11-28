import { createHash } from "node:crypto";
import {
  Connection,
  PublicKey,
  SystemProgram,
  type VersionedTransactionResponse
} from "@solana/web3.js";
import type { Contract } from "@trustpay/shared";
import type { TransactionOperation } from "./repository.js";

export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const ASSOCIATED_TOKEN_PROGRAM_ID = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
export const OFFICIAL_DEVNET_ESCROW_PROGRAM_ID = "FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW";
const ESCROW_SEED = Buffer.from("escrow", "utf8");
const ESCROW_ACCOUNT_DATA_LENGTH = 261;
const ESCROW_TOKEN_PROGRAM_OFFSET = 168;
const ESCROW_AMOUNT_OFFSET = 200;
const ESCROW_STATUS_OFFSET = 256;
const DEVNET_GENESIS_HASH = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const ESCROW_ACCOUNT_DISCRIMINATOR = createHash("sha256")
  .update("account:Escrow", "utf8")
  .digest()
  .subarray(0, 8);

export type VerificationExpectation = {
  contract: Contract;
  chainContractId: string;
  escrowPda: string;
  programId: string;
  operation: TransactionOperation;
  actorWallet: string;
  arbitratorWallet?: string;
  arbitrationDecision?: "release" | "refund" | "partial";
  expirySource?: "expired_unconfirmed" | "expired_arbitrator";
  allocation?: {
    buyerAmountMinor: string;
    sellerAmountMinor: string;
    buyerClaimed: boolean;
    sellerClaimed: boolean;
    source: "arbitrator" | "expired_unconfirmed" | "expired_arbitrator";
    decision: "release" | "refund" | "partial" | null;
  };
};

export type VerificationResult =
  | { state: "confirmed" }
  | { state: "pending" }
  | { state: "failed"; reason: string }
  | { state: "unavailable" };

export type TokenMintLookup =
  | { state: "valid"; tokenProgram: string }
  | { state: "not_found" }
  | { state: "unavailable" };

export interface SignatureVerifier {
  tokenProgramForMint(mintAddress: string): Promise<TokenMintLookup>;
  verify(
    signature: string,
    expectation: VerificationExpectation
  ): Promise<VerificationResult>;
}

export function deriveChainContractId(contractId: string): string {
  return createHash("sha256").update(contractId, "utf8").digest("hex");
}

export function deriveEscrowAddress(programId: string, chainContractId: string): string {
  if (!/^[a-f0-9]{64}$/.test(chainContractId)) {
    throw new Error("L'identifiant on-chain doit être composé de 32 octets hexadécimaux.");
  }
  const [address] = PublicKey.findProgramAddressSync(
    [ESCROW_SEED, Buffer.from(chainContractId, "hex")],
    new PublicKey(programId)
  );
  return address.toBase58();
}

export function deriveAssociatedTokenAddress(
  ownerAddress: string,
  mintAddress: string,
  tokenProgram: string
): string {
  const [address] = PublicKey.findProgramAddressSync(
    [
      new PublicKey(ownerAddress).toBuffer(),
      new PublicKey(tokenProgram).toBuffer(),
      new PublicKey(mintAddress).toBuffer()
    ],
    new PublicKey(ASSOCIATED_TOKEN_PROGRAM_ID)
  );
  return address.toBase58();
}

export class DevnetSignatureVerifier implements SignatureVerifier {
  private lastNetworkCheck: { checkedAt: number; isDevnet: boolean } | undefined;

  constructor(private readonly connection: Connection) {}

  async tokenProgramForMint(mintAddress: string): Promise<TokenMintLookup> {
    const network = await this.ensureDevnet();
    if (network !== "valid") return { state: "unavailable" };
    try {
      const account = await this.connection.getAccountInfo(new PublicKey(mintAddress), "confirmed");
      if (!account
        || account.data.length !== 82
        || account.data[45] !== 1
        || account.data[46] !== 0) {
        return { state: "not_found" };
      }
      const owner = account.owner.toBase58();
      return owner === TOKEN_PROGRAM_ID || owner === TOKEN_2022_PROGRAM_ID
        ? { state: "valid", tokenProgram: owner }
        : { state: "not_found" };
    } catch {
      return { state: "unavailable" };
    }
  }

  async verify(
    signature: string,
    expectation: VerificationExpectation
  ): Promise<VerificationResult> {
    const network = await this.ensureDevnet();
    if (network !== "valid") return { state: "unavailable" };
    let signatureStatus;
    try {
      signatureStatus = await this.connection.getSignatureStatus(signature, {
        searchTransactionHistory: true
      });
    } catch {
      return { state: "unavailable" };
    }
    const status = signatureStatus.value;
    if (!status) return { state: "pending" };
    if (status.err) return { state: "failed", reason: "La transaction Solana a échoué." };
    if (status.confirmationStatus !== "confirmed" && status.confirmationStatus !== "finalized") {
      return { state: "pending" };
    }

    let transaction;
    try {
      transaction = await this.connection.getTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0
      });
    } catch {
      return { state: "unavailable" };
    }
    if (!transaction || !transaction.meta) return { state: "pending" };
    if (!transaction.transaction.signatures.includes(signature)) {
      return { state: "failed", reason: "La signature ne correspond pas à la transaction retournée." };
    }
    if (transaction.meta.err) {
      return { state: "failed", reason: "La transaction Solana a échoué." };
    }

    let escrowInfo;
    try {
      escrowInfo = await this.connection.getAccountInfo(
        new PublicKey(expectation.escrowPda),
        "confirmed"
      );
    } catch {
      return { state: "unavailable" };
    }

    try {
      return this.validateTransaction(transaction, escrowInfo, expectation);
    } catch {
      return { state: "failed", reason: "La transaction escrow a un format inattendu." };
    }
  }

  private async ensureDevnet(): Promise<"valid" | "unavailable"> {
    const now = Date.now();
    if (this.lastNetworkCheck && now - this.lastNetworkCheck.checkedAt < 60_000) {
      return this.lastNetworkCheck.isDevnet ? "valid" : "unavailable";
    }
    try {
      const isDevnet = await this.connection.getGenesisHash() === DEVNET_GENESIS_HASH;
      this.lastNetworkCheck = { checkedAt: now, isDevnet };
      return isDevnet ? "valid" : "unavailable";
    } catch {
      return "unavailable";
    }
  }

  private validateTransaction(
    transaction: VersionedTransactionResponse,
    escrowInfo: Awaited<ReturnType<Connection["getAccountInfo"]>>,
    expectation: VerificationExpectation
  ): VerificationResult {
    const failed = (reason: string): VerificationResult => ({ state: "failed", reason });
    const expectedProgram = OFFICIAL_DEVNET_ESCROW_PROGRAM_ID;
    if (expectation.programId !== expectedProgram
      || deriveChainContractId(expectation.contract.id) !== expectation.chainContractId
      || deriveEscrowAddress(expectation.programId, expectation.chainContractId) !== expectation.escrowPda) {
      return failed("Le program ID ou le PDA ne correspond pas au contrat attendu.");
    }
    const message = transaction.transaction.message;
    const meta = transaction.meta;
    if (!meta || meta.err) return failed("La transaction Solana a échoué.");
    const accountKeys = message.version === 0
      ? message.getAccountKeys({ accountKeysFromLookups: meta.loadedAddresses })
      : message.getAccountKeys();
    const keyStrings: string[] = [];
    for (let index = 0; index < accountKeys.length; index += 1) {
      const key = accountKeys.get(index);
      if (!key) return failed("La liste des comptes de la transaction est invalide.");
      keyStrings.push(key.toBase58());
    }
    const instructions = message.compiledInstructions.map(instruction => ({
      programIdIndex: instruction.programIdIndex,
      accountIndexes: instruction.accountKeyIndexes,
      data: instruction.data
    }));
    const programAddress = new PublicKey(expectation.programId).toBase58();
    const discriminator = createHash("sha256")
      .update(`global:${expectation.operation}`, "utf8")
      .digest()
      .subarray(0, 8);
    const matches = instructions.filter(instruction => {
      if (keyStrings[instruction.programIdIndex] !== programAddress) return false;
      const instructionData = Buffer.from(instruction.data);
      return instructionData.subarray(0, 8).equals(discriminator);
    });
    if (matches.length !== 1) {
      return failed("La transaction doit contenir exactement une instruction escrow attendue.");
    }
    const matched = matches[0];
    const accountAddresses: string[] = [];
    for (const index of matched.accountIndexes) {
      const address = keyStrings[index];
      if (!address) return failed("L'instruction référence un compte inconnu.");
      accountAddresses.push(address);
    }

    const operation = expectation.operation;
    const isParty = expectation.actorWallet === expectation.contract.buyerWallet
      || expectation.actorWallet === expectation.contract.sellerWallet;
    if (((operation === "initialize" || operation === "deposit" || operation === "confirm_receipt")
        && expectation.actorWallet !== expectation.contract.buyerWallet)
      || (operation === "deliver" && expectation.actorWallet !== expectation.contract.sellerWallet)
      || (operation === "decide" && expectation.actorWallet !== expectation.arbitratorWallet)
      || (operation === "close_escrow" && expectation.actorWallet !== expectation.contract.buyerWallet)
      || (["open_dispute", "expire", "release", "claim", "cancel"].includes(operation) && !isParty)) {
      return failed("Le wallet n'est pas autorisé pour cette opération.");
    }

    const tokenProgram = operation === "initialize"
      ? accountAddresses[6]
      : operation === "close_escrow"
        ? accountAddresses[4]
        : escrowInfo && escrowInfo.data.length >= ESCROW_ACCOUNT_DATA_LENGTH
          ? new PublicKey(escrowInfo.data.subarray(
              ESCROW_TOKEN_PROGRAM_OFFSET,
              ESCROW_TOKEN_PROGRAM_OFFSET + 32
            )).toBase58()
          : undefined;
    if (!tokenProgram
      || (tokenProgram !== TOKEN_PROGRAM_ID && tokenProgram !== TOKEN_2022_PROGRAM_ID)) {
      return failed("Le Token Program enregistré est invalide.");
    }

    const vault = deriveAssociatedTokenAddress(
      expectation.escrowPda,
      expectation.contract.tokenMint,
      tokenProgram
    );
    const buyerAta = deriveAssociatedTokenAddress(
      expectation.contract.buyerWallet,
      expectation.contract.tokenMint,
      tokenProgram
    );
    const sellerAta = deriveAssociatedTokenAddress(
      expectation.contract.sellerWallet,
      expectation.contract.tokenMint,
      tokenProgram
    );
    const accountsByOperation: Record<TransactionOperation, string[]> = {
      initialize: [
        expectation.escrowPda, expectation.contract.tokenMint, vault,
        expectation.contract.buyerWallet, expectation.contract.sellerWallet,
        expectation.arbitratorWallet ?? "", tokenProgram,
        ASSOCIATED_TOKEN_PROGRAM_ID, SystemProgram.programId.toBase58()
      ],
      deposit: [
        expectation.escrowPda, expectation.contract.tokenMint,
        buyerAta, vault, expectation.contract.buyerWallet, tokenProgram
      ],
      deliver: [expectation.escrowPda, expectation.contract.sellerWallet],
      confirm_receipt: [expectation.escrowPda, expectation.contract.buyerWallet],
      open_dispute: [expectation.escrowPda, expectation.actorWallet],
      decide: [
        expectation.escrowPda, vault, expectation.contract.tokenMint,
        expectation.arbitratorWallet ?? "", tokenProgram
      ],
      expire: [
        expectation.escrowPda, vault, expectation.contract.tokenMint,
        expectation.actorWallet, tokenProgram
      ],
      release: [
        expectation.escrowPda, expectation.contract.tokenMint, vault,
        sellerAta, expectation.actorWallet, tokenProgram
      ],
      claim: [
        expectation.escrowPda, expectation.contract.tokenMint, vault,
        deriveAssociatedTokenAddress(expectation.actorWallet, expectation.contract.tokenMint, tokenProgram),
        expectation.actorWallet, tokenProgram
      ],
      cancel: [
        expectation.escrowPda, expectation.contract.tokenMint, vault,
        buyerAta, expectation.contract.buyerWallet, expectation.contract.sellerWallet, tokenProgram
      ],
      close_escrow: [
        expectation.escrowPda, expectation.contract.tokenMint, vault,
        expectation.contract.buyerWallet, tokenProgram
      ]
    };
    const expectedAccounts = accountsByOperation[operation];
    if (accountAddresses.length !== expectedAccounts.length
      || accountAddresses.some((address, index) => address !== expectedAccounts[index])) {
      return failed("L'ordre ou l'identité des comptes ne correspond pas à l'interface Anchor.");
    }

    const signers = operation === "cancel"
      ? [expectation.contract.buyerWallet, expectation.contract.sellerWallet]
      : operation === "decide"
        ? [expectation.arbitratorWallet ?? ""]
        : [expectation.actorWallet];
    for (const signer of signers) {
      const index = keyStrings.indexOf(signer);
      if (!signer || index < 0 || index >= message.header.numRequiredSignatures) {
        return failed("Un signataire requis ne signe pas la transaction.");
      }
    }

    const instructionData = Buffer.from(matched.data);
    if (operation === "initialize") {
      const reviewPeriod = expectation.contract.reviewPeriodSecs;
      const disputeTimeout = expectation.contract.disputeTimeoutSecs;
      if (reviewPeriod === undefined || disputeTimeout === undefined) {
        return failed("Les périodes de révision et de litige sont absentes du contrat.");
      }
      const dueAt = BigInt(Math.floor(Date.parse(expectation.contract.dueAt) / 1000));
      if (instructionData.length !== 72
        || !instructionData.subarray(8, 40).equals(Buffer.from(expectation.chainContractId, "hex"))
        || instructionData.readBigUInt64LE(40).toString() !== expectation.contract.amountMinor
        || instructionData.readBigInt64LE(48) !== dueAt
        || instructionData.readBigInt64LE(56) !== BigInt(reviewPeriod)
        || instructionData.readBigInt64LE(64) !== BigInt(disputeTimeout)) {
        return failed("Les arguments initialize ne correspondent pas aux conditions enregistrées.");
      }
    } else if (operation === "decide") {
      if (!expectation.arbitrationDecision || !expectation.allocation || instructionData.length !== 25) {
        return failed("La décision ou les allocations attendues sont absentes.");
      }
      const decision = expectation.arbitrationDecision === "release" ? 0
        : expectation.arbitrationDecision === "refund" ? 1 : 2;
      if (instructionData[8] !== decision
        || instructionData.readBigUInt64LE(9).toString() !== expectation.allocation.buyerAmountMinor
        || instructionData.readBigUInt64LE(17).toString() !== expectation.allocation.sellerAmountMinor) {
        return failed("Les arguments de décision et d'allocation ne correspondent pas aux données enregistrées.");
      }
    } else if (instructionData.length !== 8) {
      return failed("Les données de l'instruction Anchor sont de longueur inattendue.");
    }

    if (operation === "close_escrow") {
      return escrowInfo === null ? { state: "confirmed" } : failed("Le compte escrow n'a pas été fermé.");
    }
    if (!escrowInfo
      || !escrowInfo.owner.equals(new PublicKey(expectation.programId))
      || escrowInfo.data.length !== ESCROW_ACCOUNT_DATA_LENGTH
      || !escrowInfo.data.subarray(0, 8).equals(ESCROW_ACCOUNT_DISCRIMINATOR)) {
      return failed("Compte escrow absent ou invalide.");
    }
    const data = escrowInfo.data;
    const expectedStatus: Partial<Record<TransactionOperation, number>> = {
      initialize: 0, deposit: 1, deliver: 2, confirm_receipt: 3,
      open_dispute: 4, decide: 5, expire: 5, release: 7, cancel: 8
    };
    const buyerAllocation = operation === "decide" || operation === "claim" || operation === "expire"
      ? expectation.allocation?.buyerAmountMinor
      : operation === "release" || operation === "cancel" ? "0" : undefined;
    const sellerAllocation = operation === "decide" || operation === "claim" || operation === "expire"
      ? expectation.allocation?.sellerAmountMinor
      : operation === "release" ? expectation.contract.amountMinor
        : operation === "cancel" ? "0" : undefined;
    const buyerClaimed = operation === "release" ? false
      : operation === "claim" && expectation.actorWallet === expectation.contract.buyerWallet
        ? true : expectation.allocation?.buyerClaimed;
    const sellerClaimed = operation === "release" ? true
      : operation === "claim" && expectation.actorWallet === expectation.contract.sellerWallet
        ? true : expectation.allocation?.sellerClaimed;
    const finalStatus = operation === "claim"
      ? (buyerClaimed || buyerAllocation === "0") && (sellerClaimed || sellerAllocation === "0") ? 7 : 6
      : expectedStatus[operation];
    const settlement = operation === "release" ? 1
      : operation === "cancel" ? 2
        : operation === "decide"
          ? expectation.arbitrationDecision === "release" ? 3
            : expectation.arbitrationDecision === "refund" ? 4 : 5
          : operation === "expire"
            ? expectation.expirySource === "expired_arbitrator" ? 7 : 6
            : operation === "claim"
              ? expectation.allocation?.source === "arbitrator"
                ? expectation.arbitrationDecision === "release" ? 3
                  : expectation.arbitrationDecision === "refund" ? 4 : 5
                : expectation.allocation?.source === "expired_arbitrator" ? 7 : 6
              : 0;
    if (data.subarray(8, 40).toString("hex") !== expectation.chainContractId
      || new PublicKey(data.subarray(40, 72)).toBase58() !== expectation.contract.tokenMint
      || new PublicKey(data.subarray(72, 104)).toBase58() !== expectation.contract.buyerWallet
      || new PublicKey(data.subarray(104, 136)).toBase58() !== expectation.contract.sellerWallet
      || new PublicKey(data.subarray(136, 168)).toBase58() !== expectation.arbitratorWallet
      || new PublicKey(data.subarray(ESCROW_TOKEN_PROGRAM_OFFSET, ESCROW_TOKEN_PROGRAM_OFFSET + 32)).toBase58() !== tokenProgram
      || data.readBigUInt64LE(ESCROW_AMOUNT_OFFSET).toString() !== expectation.contract.amountMinor
      || data[ESCROW_STATUS_OFFSET] !== finalStatus
      || data[257] !== settlement
      || (buyerAllocation !== undefined && data.readBigUInt64LE(240).toString() !== buyerAllocation)
      || (sellerAllocation !== undefined && data.readBigUInt64LE(248).toString() !== sellerAllocation)
      || (buyerClaimed !== undefined && data[258] !== Number(buyerClaimed))
      || (sellerClaimed !== undefined && data[259] !== Number(sellerClaimed))) {
      return failed("L'état on-chain ne correspond pas au contrat, à l'allocation ou à l'opération.");
    }

    const transfer = operation === "deposit"
      ? [accountAddresses[2], accountAddresses[3], expectation.contract.buyerWallet, expectation.escrowPda, BigInt(expectation.contract.amountMinor)] as const
      : operation === "release"
        ? [accountAddresses[2], accountAddresses[3], expectation.escrowPda, expectation.contract.sellerWallet, BigInt(expectation.contract.amountMinor)] as const
        : operation === "claim"
          ? [
              accountAddresses[2],
              accountAddresses[3],
              expectation.escrowPda,
              expectation.actorWallet,
              BigInt(expectation.actorWallet === expectation.contract.buyerWallet
                ? expectation.allocation?.buyerAmountMinor ?? "0"
                : expectation.allocation?.sellerAmountMinor ?? "0")
            ] as const
          : undefined;
    if (transfer) {
      if (!this.verifyTokenBalanceChanges(
        meta,
        keyStrings,
        transfer[0],
        transfer[1],
        expectation.contract.tokenMint,
        transfer[2],
        transfer[3],
        transfer[4]
      )) return failed("Les soldes SPL ne montrent pas le transfert exact attendu.");
    } else {
      const vaultIndex = keyStrings.indexOf(vault);
      if (vaultIndex >= 0
        && this.tokenDelta(meta, keyStrings, vault, expectation.contract.tokenMint) !== 0n) {
        return failed("Une instruction sans transfert a modifié le solde du vault.");
      }
    }
    return { state: "confirmed" };
  }

  private verifyTokenBalanceChanges(
    meta: NonNullable<VersionedTransactionResponse["meta"]>,
    keys: string[],
    sourceAddress: string,
    destinationAddress: string,
    mint: string,
    sourceOwner: string,
    destinationOwner: string,
    amount: bigint
  ): boolean {
    const sourceDelta = this.tokenDelta(meta, keys, sourceAddress, mint);
    const destinationDelta = this.tokenDelta(meta, keys, destinationAddress, mint);
    if (
      this.tokenOwner(meta, keys, sourceAddress, mint) !== sourceOwner
      || this.tokenOwner(meta, keys, destinationAddress, mint) !== destinationOwner
    ) return false;
    return sourceDelta === -amount && destinationDelta === amount;
  }

  private tokenOwner(
    meta: NonNullable<VersionedTransactionResponse["meta"]>,
    keys: string[],
    address: string,
    mint: string
  ): string | undefined {
    const index = keys.indexOf(address);
    return meta.postTokenBalances?.find(balance =>
      balance.accountIndex === index && balance.mint === mint
    )?.owner;
  }

  private tokenDelta(
    meta: NonNullable<VersionedTransactionResponse["meta"]>,
    keys: string[],
    address: string,
    mint: string
  ): bigint {
    const index = keys.indexOf(address);
    if (index < 0) return 0n;
    const pre = meta.preTokenBalances?.find(balance =>
      balance.accountIndex === index && balance.mint === mint
    );
    const post = meta.postTokenBalances?.find(balance =>
      balance.accountIndex === index && balance.mint === mint
    );
    return BigInt(post?.uiTokenAmount.amount ?? "0") - BigInt(pre?.uiTokenAmount.amount ?? "0");
  }
}
