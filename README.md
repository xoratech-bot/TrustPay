# TrustPay

**TrustPay is digital trust infrastructure for agreements that need clear
terms, traceable milestones, and enforceable settlement.** It combines
wallet-authenticated digital agreements, a PostgreSQL-backed API, and a
Solana program that holds SPL tokens in escrow.

The MVP focuses on a single agreement workflow on Solana Devnet. It is not
simply a payment app: it models agreement acceptance, delivery, receipt,
disputes, arbitration decisions, and beneficiary claims as separate,
verifiable steps.

## The problem and our approach

When parties agree to exchange work, goods, or services, they may lack a
shared, transparent way to record terms, hold funds during performance, and
settle disagreements. TrustPay explores how signed digital agreements and
programmable escrow can make those steps more traceable without giving the
backend custody of users' wallets.

The parties sign agreement acceptances with their own wallets. The buyer funds
an on-chain escrow. Delivery and receipt are recorded as distinct milestones.
If a dispute occurs, a human arbitrator records an allocation decision on-chain.
The decision does not itself transfer funds: each beneficiary submits a
separate claim for their own allocation.

## Arbitration and partial allocation

The arbitrator can record:

- **Release:** 100% of the distributable amount to the seller.
- **Refund:** 100% to the buyer.
- **Partial allocation:** an exact integer amount for each party, such as 70
  units to the seller and 30 to the buyer out of 100.

All amounts use the token's smallest units. The allocation sum must equal the
escrow amount exactly. The program validates the beneficiary and destination,
and records each claim to prevent an unauthorized or repeated withdrawal.
Unclaimed funds remain in the escrow vault; the MVP does not reassign them
automatically.

## Architecture

- **Wallet client:** Phantom signs authentication challenges and agreement
  acceptances. The current frontend does not yet build, sign, or submit Solana
  transactions; private keys remain with the wallet. This repository does not
  include a production frontend.
- **REST API:** Node.js, Express, and TypeScript handle sessions, agreement
  workflows, evidence references, idempotency, and RPC verification.
- **PostgreSQL:** stores agreement metadata, signed acceptances, sessions,
  transaction confirmations, disputes, allocations, and audit history.
- **Solana program:** one Anchor escrow program owns on-chain state and SPL
  token vaults. Program constraints, not API trust, protect escrow funds.
- **Shared contracts and OpenAPI:** expose TypeScript data types and the REST
  API description.

For detailed behavior, see the [architecture](docs/ARCHITECTURE.md),
[security notes](docs/SECURITY.md), [data model](docs/DATA_MODEL.md),
[API integration guide](apps/api/INTEGRATION.md), and
[Anchor interface](programs/escrow/INTERFACE.md). See the [API README](apps/api/README.md)
for concrete Solana SDK usage and the [web README](apps/web/README.md) for
frontend integration status.

## Implementation and evidence

| Area | Status |
|---|---|
| Wallet challenge authentication and persisted sessions | Implemented |
| Versioned agreement acceptance with required wallet signatures | Implemented |
| Anchor escrow and dispute-window correction | Implemented, locally flow-tested, and verified on Devnet |
| Release, refund, and exact partial allocations | Implemented and covered by local flow tests |
| Devnet program deployment | Current source build deployed and verified |
| Deployed ELF compared with current local build | Verified byte-for-byte by matching SHA-256 |
| Backend RPC verification | Implemented; automated verifier tests use simulated RPC responses |
| API test suite | 28 passed; 7 PostgreSQL integration tests skipped (no test database configured) |
| Rust escrow flow tests | 12 passed locally, including post-confirmation dispute rejection |
| Frontend tests, lint, and production build | 13 tests passed; lint and build passed |
| Strict frontend TypeScript check | Passed |
| Complete financial flow on Devnet | Not tested end to end |
| Mainnet, fiat, and production use | Not implemented |

Test results are local evidence, not proof of a complete Devnet user journey.
See [Project Status](docs/STATUS.md) for limitations and the roadmap.

## Solana Devnet deployment

- **Network:** Solana Devnet
- **Program ID:** `FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW`
- **Deployment authority:** `3ggQ9B2egfgvMuu4mDg7opYeVc91sjSYfDRxyrabC17B`
- **Explorer:** [TrustPay escrow program on Devnet](https://explorer.solana.com/address/FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW?cluster=devnet)

The current deployed ELF and local source artifact are 348,608 bytes and have
the same SHA-256:
`85fd673a66187dacb889ae73c13d64d1138dde0ddc478458a94c193da58cb1f4`.
The post-confirmation dispute restriction is included in this deployed build.
The upgrade was confirmed in slot `527539264` by transaction
[`5sVzMzCVRq3PNw9RKUGZMqDGRQZierzf8USt9KvA9qFmnHM5tRwxyJcTc3oL9Jqe1xhQ6JqFpdQXJnRBeBx33d65`](https://explorer.solana.com/tx/5sVzMzCVRq3PNw9RKUGZMqDGRQZierzf8USt9KvA9qFmnHM5tRwxyJcTc3oL9Jqe1xhQ6JqFpdQXJnRBeBx33d65?cluster=devnet).
The program ID and deployment authority remain unchanged. This byte-for-byte
verification does not prove a complete financial workflow; that flow remains
untested on Devnet.

## Install and run the API

### Prerequisites

- Node.js 20 or later and npm.
- PostgreSQL.
- Solana CLI and Anchor CLI 1.2.1 for Anchor builds.
- Rust toolchain compatible with the repository's Solana SBF build.

The local flow-test artifact was built with Solana platform-tools v1.57 and
its Rust 1.95 SBPF compiler, then tested with `solana-program-test` 2.3.1.
Use a compatible toolchain when rebuilding the SBF artifact.

### Setup

```bash
git clone --branch main --single-branch https://github.com/xoratech-bot/TrustPay.git
cd TrustPay
npm ci
cp apps/api/.env.example apps/api/.env
```

Create a PostgreSQL database and set `DATABASE_URL` in `apps/api/.env` to
credentials for a local development role. The migration role needs permission
to create the project tables and the `pgcrypto` extension in the `public`
schema. Use a separate, least-privilege migration role for production.

The example configuration targets Devnet and includes the deployed
`SOLANA_ESCROW_PROGRAM_ID`. Set `SOLANA_ARBITER_WALLET` to a valid public key
that is different from the contract parties. Configure `AUTH_DOMAIN` and
`CORS_ORIGINS` for the local client as needed. Do not put private keys or seed
phrases in `.env`.

Apply migrations and build:

```bash
npm run migrate --workspace @trustpay/api
npm run build
```

Start the API:

```bash
npm run dev:api
curl http://127.0.0.1:3001/api/v1/health
```

The default API address is `http://127.0.0.1:3001`. Wallets authenticate by
signing a one-time challenge; protected routes require the returned Bearer
token.

## Build and tests

```bash
npm test
TEST_DATABASE_URL='postgresql:///trustpay_test?host=/var/run/postgresql' npm test
anchor build --ignore-keys --tools-version v1.57
cargo test -p escrow --test flow -- --test-threads=1
```

The first API test command runs unit and mocked-RPC tests; PostgreSQL
integration tests are skipped when `TEST_DATABASE_URL` is unset. The second
command requires a local test database. The explicit `v1.57` platform-tools
version is needed to reproduce the successful SBF build and flow tests in this
environment. `anchor build --ignore-keys` preserves the declared program ID
and does not deploy. The Rust flow suite runs locally and requires a freshly
built `target/deploy/escrow.so`.

## Repository map

```text
apps/api/                  REST API, PostgreSQL repository, verifier, tests
packages/shared/           Shared TypeScript contracts and statuses
programs/escrow/           Anchor program, interface notes, Rust flow tests
migrations/                Forward-only PostgreSQL migrations
docs/                       Architecture, status, security, and data model
docs/presentation/          Pitch, demo outline, and jury FAQ
docs/openapi.yaml           REST API contract
Anchor.toml                 Anchor program ID and Devnet provider configuration
Cargo.toml                  Rust workspace configuration
```

## For hackathon reviewers

- [Project status and roadmap](docs/STATUS.md)
- [Short pitch](docs/presentation/PITCH.md)
- [Demo walkthrough](docs/presentation/DEMO_SCRIPT.md) — proposed flow; the
  full Devnet financial journey is not yet verified.
- [Jury FAQ](docs/presentation/JURY_FAQ.md)

TrustPay is an MVP and has not been audited for mainnet or production use.
Read the [security limitations](docs/SECURITY.md) before evaluating its
readiness.
