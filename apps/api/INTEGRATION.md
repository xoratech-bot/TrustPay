# API and Anchor Integration Reference

This document describes the current implementation. It complements
[`docs/openapi.yaml`](../../docs/openapi.yaml) and the shared TypeScript types;
it does not replace them.

## API routes

Private routes use `Authorization: Bearer <accessToken>`. The authenticated
wallet is derived from the verified session, not from a caller-supplied
`x-user-wallet` header. Successful responses return their resource directly;
errors use `{ error: { code, message, details, requestId } }`.

| Route | Request | Result |
|---|---|---|
| `GET /api/v1/health` | — | Service and network status |
| `POST /api/v1/auth/challenge` | `{ walletAddress }` | Nonce, exact message to sign, expiry |
| `POST /api/v1/auth/verify` | `{ walletAddress, nonce, signature }` | Bearer token and expiry |
| `POST /api/v1/auth/logout` | — | Revokes the session |
| `POST /api/v1/contracts` | Terms, `amountMinor`, wallets, mint, due date | `DRAFT` contract and canonical `termsHash` |
| `GET /api/v1/contracts` | — | Contracts visible to the authenticated wallet |
| `GET /api/v1/contracts/:contractId` | — | Contract, events, and evidence |
| `POST /api/v1/contracts/:contractId/accept` | `{ acceptedVersion, termsHash, signature }` | Versioned, cryptographically signed acceptance |
| `POST /api/v1/contracts/:contractId/funding-intent` | — | Expected PDA, mint, vault, accounts, and `initialize`/`deposit` parameters |
| `POST /api/v1/contracts/:contractId/transactions/confirm` | `{ signature, operation, escrowPda? }` | Verifies transaction and persists confirmation |
| `POST /api/v1/contracts/:contractId/delivery` | Evidence object | API evidence plus required on-chain `deliver` action |
| `POST /api/v1/contracts/:contractId/confirm-completion` | — | Receipt intent plus required `confirm_receipt` action |
| `POST /api/v1/contracts/:contractId/disputes` | `{ reason }` | API dispute record plus required `open_dispute` action |
| `GET /api/v1/contracts/:contractId/disputes` | — | Dispute and evidence |
| `POST /api/v1/disputes/:disputeId/evidence` | Evidence object | Evidence associated with the dispute |
| `POST /api/v1/disputes/:disputeId/decision` | Decision and optional partial amounts | API decision plus required on-chain `decide`; no transfer |

`amountMinor` and allocations are decimal integer strings in token minor
units. For `partial`, both allocations are required, positive, and must sum
exactly to the contract amount. `release` allocates all funds to the seller;
`refund` allocates all funds to the buyer. Each beneficiary must submit their
own `claim` transaction. There is no dedicated claim HTTP route: claim
signatures are submitted through `transactions/confirm`.

The confirmation endpoint accepts `initialize`, `deposit`, `deliver`,
`confirm_receipt`, `open_dispute`, `decide`, `expire`, `release`, `claim`,
`cancel`, and `close_escrow`. Each transaction signature is uniquely reserved;
reusing it for another contract or operation is rejected.

## API and on-chain states

`DRAFT` and `PENDING_ACCEPTANCE` are API-only states without an escrow account.
After both parties accept, the API reports `ACCEPTED`; `initialize` creates
the on-chain escrow in `Accepted`.

| Confirmed event | API status | Anchor status |
|---|---|---|
| `initialize` | `ACCEPTED` | `Accepted` |
| `deposit` | `FUNDED` | `Funded` |
| `deliver` | `DELIVERED` | `Delivered` |
| `confirm_receipt` | `CONFIRMED` | `Confirmed` |
| `open_dispute` | `DISPUTED` | `Disputed` |
| `decide` or `expire` | `AWAITING_CLAIMS` | `AwaitingClaims` |
| First successful claim, while another allocation remains | `PARTIALLY_SETTLED` | `PartiallySettled` |
| All allocations claimed, or normal `release` | `SETTLED` | `Settled` |
| Mutual `cancel` before funding | `CANCELLED` | `Cancelled` |
| `close_escrow` | Unchanged | Escrow account closed |

Delivery evidence, buyer receipt intent, dispute metadata, and the API-side
arbitration record can be stored before their corresponding Anchor transaction
is submitted. They are not proof of on-chain state or token movement. A
financial state transition is persisted only after the transaction verifier
confirms the on-chain operation.

## Anchor interface

Program ID: `FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW`.

The escrow PDA is derived with
`findProgramAddress([b"escrow", SHA-256(UTF-8(canonical API contract ID))],
program_id)`. The vault is the PDA's associated token account for the recorded
mint and token program.

| Instruction | Ordered accounts | Signer(s) | Main checks |
|---|---|---|---|
| `initialize` | escrow, mint, vault, depositor, beneficiary, arbitrator, token program, ATA program, system program | Buyer/depositor | Contract ID, `u64` amount, deadlines, safe mint, distinct parties |
| `deposit` | escrow, mint, depositor ATA, vault, depositor, token program | Buyer | Exact escrow amount transferred to vault |
| `deliver` / `confirm_receipt` | escrow, authority | Seller / buyer | `Funded → Delivered → Confirmed` |
| `open_dispute` | escrow, authority | Buyer or seller | `Funded` or `Delivered`; rejected after receipt confirmation |
| `decide` | escrow, vault, mint, arbitrator, token program | Arbitrator | Exact allocations; no token transfer |
| `expire` | escrow, vault, mint, authority, token program | Buyer or seller | Applicable Anchor deadline elapsed; buyer allocation |
| `release` | escrow, mint, vault, seller ATA, authority, token program | Either party | Requires `Confirmed`; transfers full amount to seller |
| `claim` | escrow, mint, vault, destination, claimant, token program | Claiming beneficiary | Own allocation, own ATA, not already claimed |
| `cancel` | escrow, mint, vault, buyer ATA, depositor, beneficiary, token program | Buyer and seller | Only `Accepted`; empty vault; both signatures |
| `close_escrow` | escrow, mint, vault, depositor, token program | Buyer/depositor | Allowed terminal/unfunded state; empty vault |

The serialized `Escrow` account is 261 bytes. Account offsets and instruction
discriminators are listed in the [program interface specification](../../programs/escrow/INTERFACE.md).

## Verification performed by the API

The verifier checks the configured program ID, contract ID digest, derived
PDA, expected Anchor instruction discriminator, exact ordered instruction
accounts, required transaction signers, instruction arguments, transaction
signature and result, and escrow account owner/discriminator/state. It checks
exact token balance deltas for `deposit`, `release`, and `claim`; for
operations expected not to transfer, it requires no vault balance change.
These checks do not replace Anchor account constraints.

The allocation becomes marked as confirmed on-chain only after the `decide`
transaction is verified. Allocation and claim metadata are persisted in
PostgreSQL. Unclaimed funds remain in the vault; the program does not enforce
a second deadline that reassigns them.

## PostgreSQL migrations

`001_initial.sql` is historical. Forward-only migrations 002-004 add backend
fields, on-chain workflow state, and mandatory acceptance signatures.
Migration 002 installs `pgcrypto` in the `public` schema. The migration runner
uses an advisory lock and SHA-256 checksums.

A legacy database without `schema_migrations` must be inspected and explicitly
baselined before upgrading; the runner cannot infer which migrations were
previously applied. Automated integration tests replay migrations in a
temporary PostgreSQL schema, but they do not replace an upgrade rehearsal on a
copy of a production database.

## Integration status

- The API is configured for Devnet and rejects a different RPC genesis hash.
- Backend verifier tests use simulated RPC responses; they do not demonstrate
  a live backend-confirmed Devnet transaction.
- The current source build, including the dispute-window correction, is
  deployed on Devnet. Its downloaded ELF matches the local artifact by
  SHA-256. A complete Devnet financial flow remains untested.
- A complete Devnet financial flow, including a test-token deposit and
  settlement, remains **not tested**.
