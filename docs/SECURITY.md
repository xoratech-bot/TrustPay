# Security

## Security model

TrustPay uses the Solana program as the security boundary for escrowed SPL
tokens. The backend verifies transactions and maintains application records,
but it does not custody user keys and cannot transfer escrow funds outside
the program.

## Implemented controls

- Wallet authentication uses short-lived, single-use challenges signed with
  Ed25519. Opaque bearer sessions are persisted by token hash, expire, and can
  be revoked.
- Final contract acceptances require a wallet signature over the exact
  contract ID, version, and canonical terms hash.
- API request bodies are validated with Zod; the API uses Helmet, a CORS
  allowlist, request-size limits, and rate limiting.
- Transaction signatures are uniquely reserved. The verifier checks the
  Devnet genesis hash, transaction result and signature, expected instruction
  discriminator, ordered accounts, required signers, contract/PDA binding,
  token movements, and resulting escrow state.
- PostgreSQL migrations are forward-only, checksum-checked, and serialized
  with an advisory lock. Contract state changes and transaction confirmation
  are persisted transactionally.
- The Anchor program validates the escrow PDA, mint owner, token program, ATA,
  parties, authority, deadlines, amount, and state. It rejects unsafe mint
  extensions, uses checked token transfers, and stores per-beneficiary claim
  state to prevent double claims.
- Arbitration decisions do not transfer tokens. Claims are restricted
  on-chain to the entitled beneficiary's own destination account.

## Test evidence and deployment

The Rust flow suite tests authorization, state transitions, mint restrictions,
mutual cancellation, release, refund, partial allocation, and individual
claims in a local `solana-program-test` runtime. Backend tests exercise RPC
verification with simulated RPC responses and PostgreSQL integration tests.
These tests do not replace a live end-to-end Devnet transaction.

The deployed Devnet program and its update authority are documented in the
[README](../README.md). The deployed ELF was verified byte-for-byte by matching
its size and SHA-256 digest with the local artifact. A full transaction flow
has not yet been verified on Devnet.

## Limitations and operational risks

- The process-local API rate limiter is not shared across instances; use a
  shared store before horizontal scaling.
- Evidence entries are references and optional content hashes, not an
  independent assessment of delivery quality.
- The arbitrator is a configured wallet and represents a trust assumption.
  The current MVP does not provide decentralized juries or a dispute appeal
  process.
- Unclaimed allocations remain in the vault indefinitely. The program has no
  second-stage deadline that reassigns or recovers them.
- PostgreSQL production migration requires a reviewed baseline for any
  pre-existing database and tested backup/restore procedures.
- Devnet test tokens have no guarantee of monetary value. The project is not
  audited or approved for mainnet or production custody.

Never commit `.env` files containing real credentials, private keys, seed
phrases, or wallet exports. The deployment wallet must remain outside source
control.
