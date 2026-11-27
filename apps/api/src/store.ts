import { randomUUID } from "node:crypto";
import type { Contract, ContractStatus } from "@trustpay/shared";

export type CreateContractInput = Omit<
  import("@trustpay/shared").CreateContractInput,
  "network"
>;

export class ContractStore {
  readonly contracts = new Map<string, Contract>();
  readonly accepted = new Map<string, Set<string>>();
  readonly confirmedSignatures = new Map<string, Set<string>>();
  readonly confirmedCompletion = new Map<string, boolean>();
  readonly evidence = new Map<string, Array<Record<string, unknown>>>();
  readonly disputes = new Map<string, Record<string, unknown>>();

  create(input: CreateContractInput, creatorId: string): Contract {
    const now = new Date().toISOString();
    const contract: Contract = {
      id: randomUUID(),
      creatorId,
      buyerWallet: input.buyerWallet,
      sellerWallet: input.sellerWallet,
      title: input.title,
      description: input.description,
      amountMinor: input.amountMinor,
      tokenMint: input.tokenMint,
      network: "devnet",
      dueAt: input.dueAt,
      acceptanceCriteria: input.acceptanceCriteria,
      version: 1,
      status: "DRAFT",
      escrowPda: null,
      txSignatures: [],
      createdAt: now,
      updatedAt: now
    };
    this.contracts.set(contract.id, contract);
    this.accepted.set(contract.id, new Set());
    this.confirmedSignatures.set(contract.id, new Set());
    this.confirmedCompletion.set(contract.id, false);
    this.evidence.set(contract.id, []);
    return contract;
  }

  list(walletAddress: string): Contract[] {
    return [...this.contracts.values()].filter(
      contract =>
        contract.creatorId === walletAddress ||
        contract.buyerWallet === walletAddress ||
        contract.sellerWallet === walletAddress
    );
  }

  get(id: string): Contract | undefined {
    return this.contracts.get(id);
  }

  isParty(contract: Contract, walletAddress: string): boolean {
    return (
      contract.creatorId === walletAddress ||
      contract.buyerWallet === walletAddress ||
      contract.sellerWallet === walletAddress
    );
  }

  setStatus(contract: Contract, status: ContractStatus): Contract {
    contract.status = status;
    contract.updatedAt = new Date().toISOString();
    return contract;
  }

  addSignature(contract: Contract, signature: string): boolean {
    const confirmed = this.confirmedSignatures.get(contract.id)!;
    if (confirmed.has(signature)) return false;
    confirmed.add(signature);
    contract.txSignatures.push(signature);
    contract.updatedAt = new Date().toISOString();
    return true;
  }
}
