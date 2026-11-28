# TrustPay

TrustPay is a wallet-authenticated escrow platform built around one custom Solana program. Buyers and sellers agree to versioned contract terms, deposit SPL tokens into a program-controlled vault, and settle through delivery confirmation, arbitration, or individual claims.

## Deployment status

- **Target cluster:** Solana Devnet
- **Declared program ID:** `FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW`
- **Devnet deployment:** Verified live on 2026-11-28. Devnet program data is owned by `BPFLoaderUpgradeab1e11111111111111111111111`, with update authority `3ggQ9B2egfgvMuu4mDg7opYeVc91sjSYfDRxyrabC17B`.
- **Deployment Explorer:** [View the program on Solana Explorer](https://explorer.solana.com/address/FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW?cluster=devnet)
- **Deployment transaction:** The exact deployment transaction signature was not retained in the repository. Report it only after recovery from the deployment authority transaction history.

The backend and program are configured for Devnet. The deployed ELF matches the currently built local artifact exactly by size and SHA-256.

## Architecture

- **API:** Node.js, Express, and TypeScript provide REST endpoints, wallet challenge authentication, persisted bearer sessions, contract workflows, idempotency, and PostgreSQL persistence.
- **Database:** PostgreSQL stores contracts, versioned acceptances, transaction confirmations, disputes, claims, and audit history. Forward-only migrations are in `migrations/`.
- **Solana:** A single custom Anchor escrow program owns escrow state and token vaults. Clients sign transactions with their own wallets; the API verifies finalized/confirmed chain activity and does not custody keys or transfer tokens on a user's behalf.
- **Shared types:** `packages/shared` contains the TypeScript contract and status types used by the API.

### Escrow workflow

1. A party creates a contract; both parties accept the same version and terms hash with wallet signatures.
2. The buyer initializes and funds the escrow with SPL tokens.
3. The seller records delivery; the buyer confirms receipt on-chain to enable normal release.
4. Either party may open a dispute. The assigned arbitrator records a `release`, `refund`, or `partial` allocation without transferring funds.
5. Each beneficiary claims only their own allocation. Claims are tracked independently and cannot be repeated.
6. Before funding, cancellation requires signatures from both parties. Timeouts record allocations; they do not bypass the program or transfer funds automatically.

The program uses integer token minor units. A partial decision requires non-zero allocations for both parties whose sum exactly equals the escrow amount. Unclaimed allocations remain in the vault.

## Solana SDK usage

These are implemented in the repository:

- The Rust program uses Anchor (`anchor-lang` and `anchor-spl`) and exposes `initialize`, `deposit`, `deliver`, `confirm_receipt`, `open_dispute`, `decide`, `expire`, `release`, `claim`, `cancel`, and `close_escrow`.
- Escrow PDAs use the `escrow` seed and the 32-byte SHA-256 contract ID. Anchor account constraints validate the PDA, mint, vault ATA, token program, claimant, and destination.
- The program invokes SPL Token through `TransferChecked` and Anchor's `TokenInterface`; it rejects mints with freeze authority, permanent delegates, transfer fees, or unsupported extensions.
- The API uses `@solana/web3.js` for public-key parsing, PDA and associated-token-account derivation, and Devnet RPC access. Its verifier checks the cluster genesis hash, transaction status and result, signature, instructions, accounts, balances, and resulting escrow state.
- Rust program-flow tests use `solana-program-test` and SPL Token test programs. These are local tests, not evidence of a Devnet deployment.

## Prerequisites

Install Node.js 20 or later, npm, PostgreSQL, Rust, Solana CLI, and Anchor CLI. The current repository configuration targets Anchor CLI 1.2.1 and Anchor Rust crates 0.32.1. The environment used for the latest local validation was Node.js 26.13.1, npm 11.20.0, Rust 1.100.0 for the workspace, Solana CLI 2.3.1, Anchor CLI 1.2.1, and PostgreSQL 17.12. The escrow artifact used by the passing local flow tests was built from source with Solana platform-tools v1.57 and its Rust 1.95 SBPF toolchain; the tests run against `solana-program-test` 2.3.1.

## Install and configure

```bash
git clone https://github.com/xoratech-bot/TrustPay.git
cd TrustPay
npm ci
cp apps/api/.env.example apps/api/.env
```

Create a PostgreSQL database and update `DATABASE_URL` in `apps/api/.env` with the local database credentials. Configure:

- `SOLANA_RPC_URL` for the intended cluster (the default is Devnet).
- `SOLANA_ESCROW_PROGRAM_ID` with the ID of a program that has actually been deployed to that cluster.
- `SOLANA_ARBITER_WALLET` with a valid arbitrator public key distinct from the contract parties.
- `AUTH_DOMAIN` and `CORS_ORIGINS` for the local or hosted API.

The API does not need or accept a user's private key. Never put private keys or seed phrases in `.env`, source control, or this repository.

Apply database migrations and build the TypeScript workspaces:

```bash
npm run migrate --workspace apps/api
npm run build
```

Migrations are applied in version order and checked against their SHA-256 checksums. Do not edit an already-applied migration; add a new forward migration instead.

## Run locally

```bash
npm run dev:api
curl http://127.0.0.1:3001/api/v1/health
```

The API listens on `127.0.0.1:3001` by default. Wallet-based authentication is performed through the challenge and verify endpoints; protected routes use the returned Bearer token.

## Build and test

```bash
npm run build
npm test
anchor build --ignore-keys
cargo test -p escrow --test flow -- --test-threads=1
```

The API integration tests use `TEST_DATABASE_URL` when set; otherwise PostgreSQL-specific tests are skipped. To run them against a test database:

```bash
TEST_DATABASE_URL='postgresql://<user>:<password>@127.0.0.1:5432/<test-database>' npm test
```

`anchor build --ignore-keys` builds without changing the declared program ID. `cargo test -p escrow --test flow -- --test-threads=1` runs the Rust `solana-program-test` flow tests against a local test runtime. Neither command deploys to Devnet.

## Repository structure

```text
apps/api/                 Express API, PostgreSQL repository, RPC verifier, tests
packages/shared/          Shared TypeScript types and contract statuses
programs/escrow/           Anchor program, interface notes, Rust flow tests
migrations/                Forward-only PostgreSQL migrations
docs/openapi.yaml          OpenAPI description of the implemented REST API
Anchor.toml                Anchor program ID, provider, and cluster configuration
Cargo.toml                 Rust workspace configuration
```

## Deployment

Deployment is intentionally not automated by this repository. Before deploying, configure a dedicated, funded Devnet provider wallet outside source control, build the program, and verify that the program ID, keypair, and source match. After deployment, verify the on-chain program account and record the deployment transaction signature and Explorer link here. Never use a private key or seed phrase from chat, commit history, or a shared example file.
