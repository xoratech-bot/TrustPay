# Architecture

TrustPay is designed as digital trust infrastructure for agreements that need
clear terms, traceable milestones, and programmable settlement. The current
MVP demonstrates one agreement and escrow workflow on Solana Devnet; it is not
a general-purpose commercial or legal platform.

## Components

- **Client / wallet integration boundary:** A client interacts with the API
  and users' wallets sign messages and Solana transactions. This repository
  does not include a production frontend, and the API never receives wallet
  private keys.
- **Node.js API:** Express and TypeScript provide wallet authentication,
  contract workflows, evidence references, arbitration records, and strict
  transaction verification.
- **PostgreSQL:** Stores agreements, acceptances, sessions, transaction
  confirmations, disputes, allocations, idempotency records, and audit events.
- **Solana Anchor program:** Owns escrow state and SPL token vaults. It enforces
  signer, PDA, mint, amount, deadline, and state-transition constraints
  independently of backend checks.
- **Shared TypeScript package and OpenAPI:** Describe selected data contracts
  and REST endpoints. The API integration guide documents implementation
  details where the shared types are not yet comprehensive.

## Transaction and trust boundaries

1. A party creates a draft digital agreement through the API.
2. Both parties sign acceptance messages over the same version and canonical
   `termsHash`. The API verifies signatures and persists acceptances.
3. The buyer requests a funding intent. The API returns deterministic account
   addresses and parameters; it does not sign or submit the transaction.
4. The buyer's wallet submits `initialize` and `deposit` transactions.
5. The API independently checks the Devnet cluster, transaction status,
   expected Anchor instruction and accounts, required signers, amounts, SPL
   balance changes, and resulting escrow account state before updating its
   records.
6. The seller submits `deliver`; the buyer may submit `confirm_receipt`.
   Normal release is enabled only after receipt confirmation.
7. A party may open a dispute while the escrow is `Funded` or `Delivered`, but
   not after receipt is confirmed. The arbitrator's `decide` instruction
   records `release`, `refund`, or `partial` allocations on-chain without
   transferring tokens.
8. Each beneficiary submits a separate `claim` transaction for their own
   allocation. The program prevents unauthorized and repeated claims.

Backend verification is an additional consistency check, not a substitute for
on-chain security. The Anchor program remains responsible for protecting the
vault even if the API is unavailable or behaves incorrectly.

## Arbitration and settlement

The escrow amount and allocations are integer values in the token's smallest
units. A partial allocation is valid only when both beneficiaries receive a
positive amount and the sum equals the escrow amount exactly.

- `release`: all distributable funds are allocated to the seller.
- `refund`: all distributable funds are allocated to the buyer.
- `partial`: the arbitrator assigns an exact amount to each party.

The decision instruction only records the allocation. Each beneficiary claims
their own share later. Unclaimed funds remain in the escrow vault; the current
program does not automatically reassign them after a second claim deadline.

## Solana interface

- Network: Solana Devnet.
- Program ID: `FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW`.
- Escrow PDA seeds: `b"escrow"` and the 32-byte SHA-256 digest of the API
  contract ID's UTF-8 bytes.
- The vault is the escrow PDA's associated token account for the recorded mint
  and token program.
- The program uses Anchor `anchor-lang` / `anchor-spl` and SPL
  `TransferChecked` through `TokenInterface`.

See the [program interface reference](../programs/escrow/INTERFACE.md) and
[contract ID derivation guide](../programs/escrow/CONTRACT_ID.md).

## Deployment and verification status

The current Devnet program was queried and downloaded after the source update.
Its ELF and the local source artifact are both 348,608 bytes and have
SHA-256
`85fd673a66187dacb889ae73c13d64d1138dde0ddc478458a94c193da58cb1f4`.
The upgrade was confirmed in slot `527539264` by transaction
`5sVzMzCVRq3PNw9RKUGZMqDGRQZierzf8USt9KvA9qFmnHM5tRwxyJcTc3oL9Jqe1xhQ6JqFpdQXJnRBeBx33d65`.
This verifies the deployed code, not a complete financial workflow on Devnet.
See [Project Status](STATUS.md) for test evidence and remaining validation.
