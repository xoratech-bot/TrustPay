# Product and Technical Decisions

This log records the current MVP decisions. It is not a substitute for the
implementation or a legal agreement.

## 27-28 November 2026

- Solana Devnet is the only supported network for this MVP. There is no
  mainnet, fiat, or production-token claim.
- PostgreSQL is the durable store for API records. Schema changes are
  forward-only migrations with checksums.
- Wallet identity is established through a one-time signed challenge and
  persisted, revocable bearer session; a caller-supplied wallet header is not
  treated as authentication.
- Contract acceptances are versioned and require signatures over the canonical
  terms hash and contract version.
- Anchor is the authority for escrow funds and on-chain state. Backend checks
  do not replace program-level validation.
- An arbitrator's decision is recorded on-chain without an automatic token
  transfer.
- Settlement decisions are `release`, `refund`, or `partial`. Allocations use
  integer token minor units and must sum exactly to the distributable amount.
- Each beneficiary submits an individual claim for their own allocation.
  Repeat or unauthorized claims are rejected by the program.
- A dispute may be opened only while an escrow is funded or delivered.
  Confirming receipt closes the dispute-opening window.
- Mutual cancellation is allowed before funding and requires both parties'
  authorization. It is not a unilateral refund mechanism.
- Evidence is stored by reference and may include a content hash; the MVP does
  not independently judge off-chain performance.

## Deferred decisions

- Production jurisdiction, legal classification, dispute policy, and
  arbitrator governance require qualified legal and product review.
- Mainnet token support, token allowlists, and production asset risk controls
  are out of scope until a separate security and operational review.
- Recovery or reassignment of unclaimed allocations is not implemented and
  must not be added without an explicit product and security decision.
