import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  type VersionedTransactionResponse
} from "@solana/web3.js";
import {
  deriveAssociatedTokenAddress,
  deriveChainContractId,
  deriveEscrowAddress,
  DevnetSignatureVerifier,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  type VerificationExpectation
} from "./solana.js";

const signature = "1".repeat(64);
const devnetGenesisHash = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

describe("Solana backend helpers", () => {
  it("derives the exact 32-byte contract identifier deterministically", () => {
    const first = deriveChainContractId("6ed22c1e-c12a-4b9c-958f-a6caefc24b3d");
    const second = deriveChainContractId("6ed22c1e-c12a-4b9c-958f-a6caefc24b3d");
    expect(first).toHaveLength(64);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(second).toBe(first);
  });

  it("derives the escrow PDA from the program seed and contract bytes only", () => {
    const program = new PublicKey("FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW");
    const contractId = "ab".repeat(32);
    const actual = deriveEscrowAddress(program.toBase58(), contractId);
    const [expected] = PublicKey.findProgramAddressSync(
      [Buffer.from("escrow"), Buffer.from(contractId, "hex")],
      program
    );
    expect(actual).toBe(expected.toBase58());
  });

  it("derives canonical associated token addresses for both supported token programs", () => {
    const escrowPda = "aMzeFug91Bmydwzhh6h7QcL2bhTVzmmj9Ki2s5N7XN7";
    const mint = "So11111111111111111111111111111111111111112";

    expect(deriveAssociatedTokenAddress(escrowPda, mint, TOKEN_PROGRAM_ID))
      .toBe("AABA2BQj7LiPCsd793MMnXMpRG5CsqMqcvgRYQcNtfhZ");
    expect(deriveAssociatedTokenAddress(escrowPda, mint, TOKEN_2022_PROGRAM_ID))
      .toBe("FUw49fexEp527uXzj4AfwToRHZehSpB76PiGRSqxNARX");
  });

  it("keeps missing and processed signatures pending without asserting success", async () => {
    const connection = new Connection("https://api.devnet.solana.com", "confirmed");
    vi.spyOn(connection, "getGenesisHash").mockResolvedValue(devnetGenesisHash);
    const status = vi.spyOn(connection, "getSignatureStatus")
      .mockResolvedValueOnce({ context: { slot: 1 }, value: null })
      .mockResolvedValueOnce({
        context: { slot: 1 },
        value: {
          slot: 1,
          confirmations: 0,
          err: null,
          confirmationStatus: "processed"
        }
      })
      .mockResolvedValueOnce({
        context: { slot: 1 },
        value: {
          slot: 1,
          confirmations: null,
          err: { InstructionError: [0, { Custom: 1 }] },
          confirmationStatus: "confirmed"
        }
      });
    const verifier = new DevnetSignatureVerifier(connection);
    const expectation: VerificationExpectation = {
      contract: {
        id: "6ed22c1e-c12a-4b9c-958f-a6caefc24b3d",
        creatorId: "11111111111111111111111111111111",
        buyerWallet: "11111111111111111111111111111111",
        sellerWallet: "11111111111111111111111111111111",
        title: "title",
        description: "description",
        amountMinor: "1",
        tokenMint: "11111111111111111111111111111111",
        network: "devnet" as const,
        dueAt: new Date().toISOString(),
        acceptanceCriteria: "criteria",
        version: 1,
        status: "ACCEPTED" as const,
        escrowPda: null,
        txSignatures: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      },
      chainContractId: "ab".repeat(32),
      escrowPda: "11111111111111111111111111111111",
      programId: "11111111111111111111111111111111",
      operation: "deposit" as const,
      actorWallet: "11111111111111111111111111111111"
    };

    await expect(verifier.verify(signature, expectation)).resolves.toEqual({ state: "pending" });
    await expect(verifier.verify(signature, expectation)).resolves.toEqual({ state: "pending" });
    await expect(verifier.verify(signature, expectation)).resolves.toMatchObject({ state: "failed" });
    expect(status).toHaveBeenCalledTimes(3);
  });

  it("accepts only initialized SPL mint accounts owned by a supported token program", async () => {
    const connection = new Connection("https://api.devnet.solana.com", "confirmed");
    vi.spyOn(connection, "getGenesisHash").mockResolvedValue(devnetGenesisHash);
    const mintAccount = {
      executable: false,
      owner: new PublicKey(TOKEN_PROGRAM_ID),
      lamports: 1,
      data: Buffer.alloc(82)
    };
    const getAccountInfo = vi.spyOn(connection, "getAccountInfo")
      .mockResolvedValue(mintAccount);
    const verifier = new DevnetSignatureVerifier(connection);
    const mintAddress = Keypair.generate().publicKey.toBase58();

    mintAccount.data[45] = 1;
    await expect(verifier.tokenProgramForMint(mintAddress))
      .resolves.toEqual({ state: "valid", tokenProgram: TOKEN_PROGRAM_ID });

    mintAccount.data[45] = 0;
    await expect(verifier.tokenProgramForMint(mintAddress)).resolves.toEqual({ state: "not_found" });
    mintAccount.data[45] = 1;
    getAccountInfo.mockResolvedValue({
      ...mintAccount,
      owner: SystemProgram.programId
    });
    await expect(verifier.tokenProgramForMint(mintAddress)).resolves.toEqual({ state: "not_found" });
  });

  it("reports RPC errors as unavailable, not as transaction failures", async () => {
    const connection = new Connection("https://api.devnet.solana.com", "confirmed");
    vi.spyOn(connection, "getGenesisHash").mockResolvedValue(devnetGenesisHash);
    vi.spyOn(connection, "getSignatureStatus").mockRejectedValue(new Error("RPC timeout"));
    const verifier = new DevnetSignatureVerifier(connection);
    const result = await verifier.verify(signature, {
      contract: {} as never,
      chainContractId: "00".repeat(32),
      escrowPda: "11111111111111111111111111111111",
      programId: "11111111111111111111111111111111",
      operation: "deposit",
      actorWallet: "11111111111111111111111111111111"
    });
    expect(result).toEqual({ state: "unavailable" });
  });

  it("fails closed when the RPC endpoint is not Devnet", async () => {
    const connection = new Connection("https://api.devnet.solana.com", "confirmed");
    const genesis = vi.spyOn(connection, "getGenesisHash").mockResolvedValue("mainnet-genesis");
    const signatureStatus = vi.spyOn(connection, "getSignatureStatus");
    const verifier = new DevnetSignatureVerifier(connection);

    await expect(verifier.verify(signature, {
      contract: {} as never,
      chainContractId: "00".repeat(32),
      escrowPda: "11111111111111111111111111111111",
      programId: "11111111111111111111111111111111",
      operation: "deposit",
      actorWallet: "11111111111111111111111111111111"
    })).resolves.toEqual({ state: "unavailable" });
    expect(genesis).toHaveBeenCalledOnce();
    expect(signatureStatus).not.toHaveBeenCalled();
  });

  it("confirms only the expected escrow instruction and exact SPL balance movement", async () => {
    const buyer = Keypair.generate().publicKey;
    const seller = Keypair.generate().publicKey;
    const mint = Keypair.generate().publicKey;
    const contractUuid = "6ed22c1e-c12a-4b9c-958f-a6caefc24b3d";
    const contractId = deriveChainContractId(contractUuid);
    const program = new PublicKey("FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW");
    const arbitrator = Keypair.generate().publicKey;
    const escrowPda = deriveEscrowAddress(program.toBase58(), contractId);
    const source = deriveAssociatedTokenAddress(
      buyer.toBase58(),
      mint.toBase58(),
      TOKEN_PROGRAM_ID
    );
    const vault = deriveAssociatedTokenAddress(
      escrowPda,
      mint.toBase58(),
      TOKEN_PROGRAM_ID
    );
    const amount = "1000";
    const discriminator = createHash("sha256")
      .update("global:deposit")
      .digest()
      .subarray(0, 8);
    const instruction = new TransactionInstruction({
      programId: program,
      keys: [
        { pubkey: new PublicKey(escrowPda), isSigner: false, isWritable: true },
        { pubkey: mint, isSigner: false, isWritable: false },
        { pubkey: new PublicKey(source), isSigner: false, isWritable: true },
        { pubkey: new PublicKey(vault), isSigner: false, isWritable: true },
        { pubkey: buyer, isSigner: true, isWritable: false },
        { pubkey: new PublicKey(TOKEN_PROGRAM_ID), isSigner: false, isWritable: false }
      ],
      data: discriminator
    });
    const transactionMessage = new TransactionMessage({
      payerKey: buyer,
      recentBlockhash: SystemProgram.programId.toBase58(),
      instructions: [instruction]
    }).compileToV0Message();
    const transaction = new VersionedTransaction(transactionMessage);
    const keys = Array.from({ length: transactionMessage.getAccountKeys().length }, (_, index) =>
      transactionMessage.getAccountKeys().get(index)!.toBase58()
    );
    const sourceIndex = keys.indexOf(source);
    const vaultIndex = keys.indexOf(vault);
    const tokenBalance = (
      accountIndex: number,
      owner: string,
      value: string
    ) => ({
      accountIndex,
      mint: mint.toBase58(),
      owner,
      programId: TOKEN_PROGRAM_ID,
      uiTokenAmount: {
        amount: value,
        decimals: 0,
        uiAmount: Number(value),
        uiAmountString: value
      }
    });
    const response = {
      slot: 1,
      transaction: {
        message: transaction.message,
        signatures: [signature]
      },
      meta: {
        err: null,
        loadedAddresses: { writable: [], readonly: [] },
        preTokenBalances: [tokenBalance(sourceIndex, buyer.toBase58(), "1100")],
        postTokenBalances: [
          tokenBalance(sourceIndex, buyer.toBase58(), "100"),
          tokenBalance(vaultIndex, escrowPda, amount)
        ]
      },
      version: 0
    } as unknown as VersionedTransactionResponse;
    const escrowData = Buffer.alloc(261);
    createHash("sha256").update("account:Escrow").digest().subarray(0, 8)
      .copy(escrowData, 0);
    Buffer.from(contractId, "hex").copy(escrowData, 8);
    mint.toBuffer().copy(escrowData, 40);
    buyer.toBuffer().copy(escrowData, 72);
    seller.toBuffer().copy(escrowData, 104);
    arbitrator.toBuffer().copy(escrowData, 136);
    new PublicKey(TOKEN_PROGRAM_ID).toBuffer().copy(escrowData, 168);
    escrowData.writeBigUInt64LE(BigInt(amount), 200);
    escrowData[256] = 1;

    const connection = new Connection("https://api.devnet.solana.com", "confirmed");
    vi.spyOn(connection, "getGenesisHash").mockResolvedValue(devnetGenesisHash);
    vi.spyOn(connection, "getSignatureStatus").mockResolvedValue({
      context: { slot: 1 },
      value: {
        slot: 1,
        confirmations: 1,
        err: null,
        confirmationStatus: "confirmed"
      }
    });
    vi.spyOn(connection, "getTransaction").mockResolvedValue(response);
    const escrowAccountInfo = {
      executable: false,
      owner: program,
      lamports: 1,
      data: escrowData
    };
    const getAccountInfo = vi.spyOn(connection, "getAccountInfo")
      .mockResolvedValue(escrowAccountInfo);

    const verifier = new DevnetSignatureVerifier(connection);
    const expectation: VerificationExpectation = {
      contract: {
        id: contractUuid,
        creatorId: buyer.toBase58(),
        buyerWallet: buyer.toBase58(),
        sellerWallet: seller.toBase58(),
        title: "title",
        description: "description",
        amountMinor: amount,
        tokenMint: mint.toBase58(),
        network: "devnet",
        dueAt: new Date().toISOString(),
        acceptanceCriteria: "criteria",
        version: 1,
        status: "ACCEPTED",
        escrowPda,
        txSignatures: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      },
      chainContractId: contractId,
      escrowPda,
      programId: program.toBase58(),
      operation: "deposit",
      actorWallet: buyer.toBase58(),
      arbitratorWallet: arbitrator.toBase58()
    };
    expect(await verifier.verify(signature, expectation)).toEqual({ state: "confirmed" });
    expect(transaction.signatures).toHaveLength(1);

    const destinationBalance = response.meta!.postTokenBalances!
      .find(balance => balance.accountIndex === vaultIndex)!;
    const originalAmount = destinationBalance.uiTokenAmount.amount;
    destinationBalance.uiTokenAmount.amount = "999";
    expect(await verifier.verify(signature, expectation)).toMatchObject({ state: "failed" });
    destinationBalance.uiTokenAmount.amount = originalAmount;

    const compiledInstruction = response.transaction.message.compiledInstructions[0] as unknown as {
      accountKeyIndexes: number[];
      programIdIndex: number;
    };
    const originalDestinationIndex = compiledInstruction.accountKeyIndexes[3];
    compiledInstruction.accountKeyIndexes[3] = sourceIndex;
    expect(await verifier.verify(signature, expectation)).toMatchObject({ state: "failed" });
    compiledInstruction.accountKeyIndexes[3] = originalDestinationIndex;

    expect(await verifier.verify(signature, {
      ...expectation,
      escrowPda: Keypair.generate().publicKey.toBase58()
    })).toMatchObject({ state: "failed" });
    expect(await verifier.verify(signature, {
      ...expectation,
      actorWallet: seller.toBase58()
    })).toMatchObject({ state: "failed" });
    expect(await verifier.verify(signature, {
      ...expectation,
      contract: { ...expectation.contract, tokenMint: seller.toBase58() }
    })).toMatchObject({ state: "failed" });

    const originalProgramIndex = compiledInstruction.programIdIndex;
    compiledInstruction.programIdIndex = keys.indexOf(buyer.toBase58());
    expect(await verifier.verify(signature, expectation)).toMatchObject({ state: "failed" });
    compiledInstruction.programIdIndex = originalProgramIndex;

    const originalEscrowIndex = compiledInstruction.accountKeyIndexes[0];
    compiledInstruction.accountKeyIndexes[0] = keys.indexOf(buyer.toBase58());
    expect(await verifier.verify(signature, expectation)).toMatchObject({ state: "failed" });
    compiledInstruction.accountKeyIndexes[0] = originalEscrowIndex;

    const originalAuthorityIndex = compiledInstruction.accountKeyIndexes[4];
    compiledInstruction.accountKeyIndexes[4] = sourceIndex;
    expect(await verifier.verify(signature, expectation)).toMatchObject({ state: "failed" });
    compiledInstruction.accountKeyIndexes[4] = originalAuthorityIndex;

    const messageHeader = response.transaction.message.header as unknown as {
      numRequiredSignatures: number;
    };
    const originalRequiredSignatures = messageHeader.numRequiredSignatures;
    messageHeader.numRequiredSignatures = 0;
    expect(await verifier.verify(signature, expectation)).toMatchObject({ state: "failed" });
    messageHeader.numRequiredSignatures = originalRequiredSignatures;

    const originalSourceIndex = compiledInstruction.accountKeyIndexes[2];
    compiledInstruction.accountKeyIndexes[2] = vaultIndex;
    expect(await verifier.verify(signature, expectation)).toMatchObject({ state: "failed" });
    compiledInstruction.accountKeyIndexes[2] = originalSourceIndex;

    const originalTokenProgramIndex = compiledInstruction.accountKeyIndexes[5];
    compiledInstruction.accountKeyIndexes[5] = keys.indexOf(buyer.toBase58());
    expect(await verifier.verify(signature, expectation)).toMatchObject({ state: "failed" });
    compiledInstruction.accountKeyIndexes[5] = originalTokenProgramIndex;

    const originalInstructionData = (compiledInstruction as unknown as { data: Uint8Array }).data;
    (compiledInstruction as unknown as { data: Uint8Array }).data = Buffer.alloc(8);
    expect(await verifier.verify(signature, expectation)).toMatchObject({ state: "failed" });
    (compiledInstruction as unknown as { data: Uint8Array }).data = originalInstructionData;

    const originalSignature = response.transaction.signatures[0];
    response.transaction.signatures[0] = "2".repeat(64);
    expect(await verifier.verify(signature, expectation)).toMatchObject({ state: "failed" });
    response.transaction.signatures[0] = originalSignature;

    const originalStatus = escrowData[256];
    escrowData[256] = 2;
    expect(await verifier.verify(signature, expectation)).toMatchObject({ state: "failed" });
    escrowData[256] = originalStatus;

    getAccountInfo.mockResolvedValue({
      ...escrowAccountInfo,
      owner: SystemProgram.programId
    });
    expect(await verifier.verify(signature, expectation)).toMatchObject({ state: "failed" });
    getAccountInfo.mockResolvedValue(escrowAccountInfo);

    const originalDiscriminatorByte = escrowData[0];
    escrowData[0] ^= 0xff;
    expect(await verifier.verify(signature, expectation)).toMatchObject({ state: "failed" });
    escrowData[0] = originalDiscriminatorByte;
  });
});
