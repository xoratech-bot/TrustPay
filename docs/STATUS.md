# Project Status

Last verified: 28 November 2026.

## At a glance

TrustPay is an early-stage digital trust infrastructure MVP. It combines
wallet-authenticated digital agreements, a PostgreSQL-backed API, and a Solana
Anchor escrow program. The program is deployed on Solana Devnet. A complete
financial workflow has **not** yet been executed and verified end to end on
Devnet.

## Implemented

- Wallet challenge authentication with Ed25519 signatures, persisted bearer
  sessions, expiration, and revocation.
- Versioned contract acceptances with a canonical `termsHash` and required
  wallet signatures.
- PostgreSQL persistence, forward-only migrations, idempotency records, and
  append-only contract event history.
- API endpoints for contracts, funding instructions, transaction confirmation,
  delivery evidence, receipt confirmation, disputes, evidence, and arbitration
  decisions.
- Anchor instructions for escrow initialization and funding, delivery,
  receipt confirmation, disputes, arbitration, expiration, release, claims,
  mutual cancellation, and escrow closure.
- Release, refund, and partial allocation decisions. Allocations use integer
  token minor units and must sum exactly to the escrow amount.
- Individual beneficiary claims, with on-chain checks against unauthorized
  recipients and repeat claims.

## Verified

- The Devnet program exists at
  `FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW`.
- The deployed program data is owned by the upgradeable BPF loader. Its
  deployment authority is
  `3ggQ9B2egfgvMuu4mDg7opYeVc91sjSYfDRxyrabC17B`.
- The deployed ELF and the local SBF artifact matched in size (348,608 bytes)
  and SHA-256 digest
  `1355379a670a9497e496278ad6719294d22fa663dd9830e4acec9cb4baeace1c`.
- The latest recorded local validation: TypeScript build succeeded, 34 API
  tests passed against PostgreSQL, Anchor SBF build succeeded, and 11 Rust
  escrow flow tests passed in the local Solana program-test runtime.
- The API verifier is covered by simulated RPC tests; these do not constitute
  an end-to-end Devnet transaction test.

## Not tested or not verified

- A complete Devnet flow using demonstration wallets and a test SPL mint,
  including funding, release or arbitration, claims, and final balance checks.
- The backend transaction verifier against a live Devnet transaction.
- A production deployment, mainnet use, or a full frontend integration.
- A deployment transaction signature: it is not currently recorded in the
  repository.

## Known limitations

- The project is an MVP. It is not a legal escrow service and does not provide
  legal, financial, or regulatory advice.
- Evidence is stored as references and optional hashes; the system does not
  independently establish that an off-chain deliverable meets the agreement.
- The API returns deterministic funding parameters but does not sign or submit
  a user's transaction.
- The API rate limiter is process-local and is not a global control for
  horizontally scaled deployments.
- Existing production databases require an explicit migration baseline and a
  tested upgrade plan.
- Only Solana Devnet is supported. No mainnet deployment or fiat settlement is
  implemented.

## Roadmap

1. Run and record a complete, low-value Devnet demonstration using test assets.
2. Provide a reproducible client or demo flow that builds and signs each
   required wallet transaction without exposing private keys to the API.
3. Add a shared rate-limit store and production operations monitoring before
   any multi-instance deployment.
4. Review database migration and recovery procedures against a production-like
   PostgreSQL copy.
5. Assess legal, jurisdictional, custody, and token-listing requirements before
   considering any production or mainnet launch.

See the [README](../README.md), [architecture](ARCHITECTURE.md),
[security notes](SECURITY.md), and [API integration guide](../apps/api/INTEGRATION.md).
