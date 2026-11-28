# TrustPay — Jury FAQ

### What problem is TrustPay exploring?

Parties to a digital agreement may need a shared record of terms, milestones,
and settlement rules without relying only on one party's private records.
TrustPay explores wallet-signed agreements and programmable escrow as
building blocks for that trust process.

### Is this only a payment app?

No. Payments are one part of the design. The product vision is digital trust
infrastructure for agreements: authenticated acceptance, milestone tracking,
evidence references, human dispute resolution, and transparent allocation.
The current MVP supports a narrow escrow workflow, not every target market.

### What happens when a dispute is arbitrated?

The assigned arbitrator records a `release`, `refund`, or `partial` decision
on-chain. The `decide` instruction stores the allocation and does not transfer
tokens. Each beneficiary later submits a separate `claim` transaction for
their own share.

### How is a partial allocation represented?

As integer amounts in the token's smallest units. Both amounts must be
positive, and their sum must equal the distributable escrow amount exactly.
For example, an escrow of 100 units may allocate 70 to the seller and 30 to
the buyer.

### How are unauthorized and duplicate claims prevented?

The Anchor program checks that the claimant is the buyer or seller, that the
destination is the claimant's associated token account, that the claimant has
a positive allocation, and that this allocation has not already been claimed.
The backend also records unique transaction signatures, but backend checks do
not replace these on-chain constraints.

### Is the program deployed?

Yes. The program is present on Solana Devnet at
`FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW`. The deployed program data was
downloaded and matched to the local build by length and SHA-256. See the
[Explorer entry](https://explorer.solana.com/address/FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW?cluster=devnet).

### Has a complete financial flow been tested on Devnet?

No. The API/PostgreSQL and Rust program-test suites have passed locally, but
the backend verifier tests use simulated RPC responses. A live Devnet flow
covering funding, settlement or arbitration, claims, and final balances has
not yet been verified.

### Are the tokens real assets?

The program accepts eligible SPL mints on the configured network. The
repository does not establish a production token listing or imply that
Devnet test tokens have monetary value. Use only disposable test assets for a
demonstration.

### Is TrustPay ready for production or mainnet?

No. This is a hackathon MVP. It has not been audited for mainnet or production,
and its legal model, arbitrator governance, operational controls, and
unclaimed-fund policy need further review. The [project status](../STATUS.md)
lists known limitations and the roadmap.
