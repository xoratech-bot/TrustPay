# Data Model

PostgreSQL is the durable store for API state. The original
`migrations/001_initial.sql` is historical; migrations 002-004 add the current
backend, on-chain workflow, and required acceptance-signature fields. Do not
edit an already-applied migration.

## Main records

- **`users`** — public wallet identity metadata created as wallets
  authenticate or create agreements. It does not contain wallet secrets.
- **`contracts`** — parties, agreement terms, canonical terms hash, integer
  token amount, mint, due date, API status, chain contract ID, and escrow PDA.
  Current amounts use `NUMERIC(20,0)` constrained to the unsigned 64-bit range.
- **`acceptances`** — party, accepted version, terms hash, cryptographic
  signature, and timestamp. The database requires a non-empty signature.
- **`auth_challenges` / `auth_sessions`** — expiring single-use challenges and
  persisted bearer-session hashes, including expiry and revocation metadata.
- **`transaction_confirmations`** — unique Solana transaction signatures,
  operation, actor, and confirmation timestamps.
- **`contract_events`** — active contract timeline and audit history. These
  events are append-only through a database trigger.
- **`audit_events`** — legacy table retained from migration 001; the current
  repository writes workflow events to `contract_events`.
- **`evidence`** — evidence type, storage reference, optional content hash,
  submitter, and optional dispute relationship.
- **`disputes`** — dispute reason, assigned arbitrator, decision, status,
  rationale, and whether the decision is confirmed on-chain.
- **`contract_allocations`** — source of allocation, integer amounts for each
  beneficiary, on-chain decision confirmation, and per-beneficiary claim
  signatures/timestamps.
- **`dispute_allocations`** — allocation table and validation trigger created
  by migration 002. The current on-chain workflow records allocations in
  `contract_allocations`.
- **`idempotency_keys`** — request hash and stored response keyed to wallet and
  client idempotency key.
- **`completion_confirmations`** — buyer receipt-confirmation record.

## Amounts, identifiers, and consistency

Amounts are represented in PostgreSQL as exact numeric integers and exposed
through the API as decimal strings. The Anchor program uses `u64` token minor
units. No floating-point arithmetic is used for settlement allocations.

`chain_contract_id` is the lowercase hexadecimal SHA-256 digest of the exact
UTF-8 API contract ID. The escrow PDA is derived from `b"escrow"` and those
32 digest bytes. See the [PDA derivation reference](../programs/escrow/CONTRACT_ID.md).

Database checks and repository transactions enforce that allocations sum
exactly to the contract amount. On-chain program constraints independently
enforce the same condition before recording the arbitrator's decision.

## Migration behavior

- `001_initial.sql` is the historical starting schema.
- `002_backend_consolidation.sql` adds durable backend fields and tables,
  converts amount storage to `NUMERIC(20,0)`, and backfills chain IDs.
- `003_onchain_workflow.sql` adds on-chain allocation and claim tracking.
- `004_required_acceptance_signatures.sql` requires signatures on acceptances.

The migration runner serializes work with a PostgreSQL advisory lock and checks
SHA-256 checksums. Existing databases without migration history must be
inspected and explicitly baselined; the runner cannot infer which migrations
were previously applied.
