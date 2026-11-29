# TrustPay — Hackathon Pitch

## 30-second pitch

TrustPay is digital trust infrastructure for agreements where payment should
follow clear milestones. It combines wallet-signed digital agreements with a
Solana escrow that holds SPL tokens while the parties perform. If a dispute
arises, a human arbitrator records a release, refund, or partial allocation
on-chain. That decision does not move the money automatically: each
beneficiary claims only their own share. TrustPay is an MVP on Solana Devnet;
it demonstrates the program and local tests, while a complete live financial
journey remains to be verified.

## Product vision

TrustPay explores a reusable trust layer for digital agreements—not only
freelance payments. In the longer term, the same primitives could support
commercial and peer-to-peer arrangements that need agreed terms, milestone
evidence, human dispute resolution, and transparent settlement. This broader
vision is not a claim that the MVP already supports those markets or satisfies
their legal and regulatory requirements.

## What the MVP demonstrates

- Both parties cryptographically accept the same versioned agreement terms.
- The buyer can fund an Anchor-controlled SPL token escrow.
- Delivery, receipt confirmation, dispute, arbitration, and settlement are
  separate actions.
- Partial allocations use exact integer token minor units and must sum to the
  escrow amount.
- Each beneficiary submits a separate, one-time claim enforced by the program.

## Current evidence

The current Anchor source, including the post-confirmation dispute restriction,
is deployed on Solana Devnet and its downloaded ELF matches the local build by
SHA-256. Local checks passed for 28 API tests (7 database tests skipped), 13
frontend tests, and 12 Rust escrow flow tests. Frontend TypeScript, lint, and
production build passed. Backend RPC tests use simulated responses. A complete
financial journey on live Devnet has not yet been executed and verified.
