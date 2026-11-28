# TrustPay Demo Walkthrough

**Status:** Proposed walkthrough. The complete financial flow has not yet
been run end to end on Devnet. Do not present a local test, API response, or
program explorer page as evidence that a live escrow deposit and settlement
were completed.

## Suggested 3-minute presentation

### 1. Explain the problem and product (30 seconds)

Describe the coordination gap TrustPay targets: parties need shared terms,
milestone evidence, and a predictable way to resolve a disagreement. Emphasize
that TrustPay is a digital trust infrastructure experiment, not a payment
processor or legal service.

### 2. Show the deployed program (30 seconds)

Open the [TrustPay program on Solana Explorer](https://explorer.solana.com/address/FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW?cluster=devnet).
Identify the Devnet cluster and Program ID. State that the deployed ELF matched
the local artifact by size and SHA-256. Do not claim a transaction flow was
tested on Devnet.

### 3. Walk through the code and local evidence (60 seconds)

Show the Anchor instructions in `programs/escrow/src/lib.rs`, then explain:

1. Both parties sign a versioned agreement acceptance.
2. The buyer's wallet submits `initialize` and `deposit`.
3. The seller submits `deliver`; the buyer submits `confirm_receipt`.
4. If there is a dispute, the arbitrator submits `decide`.
5. `decide` records exact `release`, `refund`, or `partial` allocations but
   does not transfer tokens.
6. Each beneficiary later submits their own `claim`.

Show the local Rust tests for partial 70/30 allocation and different claim
orders. Label these as local `solana-program-test` results.

### 4. Close with honest status (30 seconds)

Report the latest recorded results: 34 API/PostgreSQL tests and 11 Rust flow
tests passed locally. Explain that backend verifier tests use simulated RPC
responses, and that live Devnet funding, claim, and final balance checks still
need to be completed.

## If a live Devnet transaction is later demonstrated

Only add this segment after it has actually been run and independently checked:

- Use dedicated demonstration wallets and a disposable test-token mint with
  no production value.
- Show transaction signatures and confirmed account/balance changes in the
  explorer.
- Show the decision transaction separately from each beneficiary claim.
- Never expose private keys, seed phrases, or wallet export files.
- Record the network, mint, signatures, and observed balances in the evidence
  notes before describing the flow as verified.
