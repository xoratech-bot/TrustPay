# TrustPay API

The TrustPay API is a Node.js/TypeScript REST service. PostgreSQL stores
agreement and workflow metadata; the Anchor program protects escrow funds and
on-chain state. The API does not receive or store user private keys and never
signs or transfers tokens on a user's behalf.

## Local setup

From the repository root:

```bash
npm ci
cp apps/api/.env.example apps/api/.env
```

Create a local PostgreSQL database and update `DATABASE_URL` in
`apps/api/.env`. The migration role needs permission to create project tables
and the `pgcrypto` extension in the `public` schema.

```bash
npm run migrate --workspace @trustpay/api
npm run dev:api
curl http://127.0.0.1:3001/api/v1/health
```

The API refuses to start without `DATABASE_URL`. Migrations are explicit,
serialized with a PostgreSQL advisory lock, and recorded in
`schema_migrations`; the application does not silently migrate the database
at startup.

## Configuration

See [`apps/api/.env.example`](.env.example). Important variables include:

- `DATABASE_URL`, `DATABASE_SSL`, and `DB_POOL_MAX`
- `SOLANA_RPC_URL` (Devnet by default)
- `SOLANA_ESCROW_PROGRAM_ID` (the deployed TrustPay program ID)
- `SOLANA_ARBITER_WALLET` (the arbitrator's public key)
- `AUTH_DOMAIN`, `CORS_ORIGINS`, `HOST`, `PORT`, and `LOG_LEVEL`

The verifier checks the Devnet genesis hash and the expected instruction,
accounts, PDA, required signers, SPL balance changes, and final escrow account
state. The backend remains a verifier and metadata service, not a custodian.

## Solana SDK usage

The API uses `@solana/web3.js` in its running verifier, not only in examples:

- `Connection` checks the Devnet genesis hash, signature status, transaction
  contents, escrow account, and pre/post token balances.
- `PublicKey` derives the contract escrow PDA and associated token addresses,
  resolves transaction account keys, and validates program/account identities.
- Versioned transaction message data is inspected to verify the Anchor
  instruction discriminator, ordered accounts, signer set, and arguments.

The ATA derivation includes the selected classic Token or Token-2022 program
ID and is covered by fixed address vectors in `apps/api/src/solana.test.ts`.
The escrow program uses Anchor SPL's `token_interface::transfer_checked` for
on-chain token transfers. The JavaScript package `@solana/spl-token` is not
currently a project dependency.

## Wallet authentication

1. Call `POST /api/v1/auth/challenge` with `{ "walletAddress": "<base58>" }`.
2. Sign the returned `message` exactly as UTF-8 bytes with the wallet.
3. Call `POST /api/v1/auth/verify` with `walletAddress`, `nonce`, and the
   Base64-encoded signature.
4. Send `Authorization: Bearer <accessToken>` to protected endpoints.
5. Call `POST /api/v1/auth/logout` to revoke the session.

Challenges expire after five minutes and can be consumed once. Opaque sessions
last twelve hours; only the SHA-256 token hash is stored in PostgreSQL.
Authentication endpoints are rate-limited.

## Workflow

1. An authorized party creates an agreement; the creator must be one of its
   buyer or seller wallets.
2. Both parties sign acceptance of the same version and canonical terms hash.
3. The buyer requests `funding-intent`. The API returns deterministic PDA/ATA
   addresses and parameters; the buyer's wallet constructs and signs
   `initialize` and `deposit`.
4. Submit each transaction signature to `transactions/confirm`. The API
   verifies the transaction and resulting on-chain state before persisting a
   financial state transition.
5. The seller records delivery evidence and submits `deliver`. The buyer may
   submit `confirm_receipt`; normal release is available only after this step.
6. Either party may open a dispute. The assigned arbitrator records `release`,
   `refund`, or `partial` on-chain with `decide`. This records allocations but
   does not transfer tokens.
7. Each beneficiary submits a separate `claim` transaction for their own
   allocation.
8. Before funding, `cancel` requires both parties' signatures. After funding,
   cancellation is unavailable; the refund decision/expiry paths apply.

Partial allocations use integer token minor units. Both parties must receive
a positive amount and the sum must equal the escrow amount exactly.

The transaction-confirmation endpoint accepts `initialize`, `deposit`,
`deliver`, `confirm_receipt`, `open_dispute`, `decide`, `expire`, `release`,
`claim`, `cancel`, and `close_escrow`. Each transaction signature can only be
associated with one operation. For detailed payloads, transitions, and account
order, see the [API/Anchor integration reference](INTEGRATION.md).

## API contract

The implemented routes are documented in
[`docs/openapi.yaml`](../../docs/openapi.yaml). OpenAPI is in English and
covers the current routes, request schemas, response schemas, status codes,
and Bearer authentication. Some shared TypeScript types remain less detailed
than the REST payloads; do not treat them as a complete substitute for
OpenAPI.

`GET /api/v1/contracts/{contractId}` returns contract details, event history,
and evidence. A `202` response means transaction confirmation is pending;
`503` indicates a required RPC or database service is unavailable; `422`
indicates an invalid transaction; and `409` indicates a conflicting or
invalid workflow state.

## Tests

```bash
npm test --workspace @trustpay/api
TEST_DATABASE_URL='postgresql:///trustpay_test?host=/var/run/postgresql' npm test --workspace @trustpay/api
npm run build
```

The API tests cover wallet authentication, authorization, simulated RPC
verification, idempotency, PostgreSQL transitions, concurrency, rollback,
constraints, allocations, and upgrades from the historical migration 001.
PostgreSQL integration tests are skipped if `TEST_DATABASE_URL` is unset.

## Implementation status and limits

- The API and Anchor program are configured for Solana Devnet; the deployed
  program is documented in the root [README](../../README.md).
- Backend RPC verification tests use simulated responses. A complete
  transaction flow against live Devnet has not yet been verified.
- The API does not build, sign, or submit users' final transactions.
- Evidence references do not independently prove that work was performed.
- Rate limiting uses process-local memory; use shared storage before relying
  on global limits across multiple server instances.
