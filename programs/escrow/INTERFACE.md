# Escrow Program Interface

Program ID: `FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW`

This reference describes the current `programs/escrow/src/lib.rs`. The API
verifier is implemented against this account layout and instruction interface.
The current source build is deployed on Devnet and matches the downloaded
program artifact byte-for-byte. A complete financial workflow has not been
verified on Devnet.

## PDA seeds

```text
["escrow", contract_id_32]
contract_id_32 = SHA-256(UTF-8(canonical_api_contract_id))
```

There is no prefix in the hash input. The mint, wallets, and bump are not PDA
seeds. The vault is the associated token account of the escrow PDA for the
recorded mint and token program.

Example:

```text
contract_id_api = 11111111-1111-4111-8111-111111111111
contract_id_32  = bd7662a5eeb41614e720d477abfcb2272e19a8a70a93b7e3bc8560d44ad326e9
pda             = aMzeFug91Bmydwzhh6h7QcL2bhTVzmmj9Ki2s5N7XN7
bump            = 255
```

## `Escrow` account layout

Discriminator: first 8 bytes of SHA-256(`account:Escrow`).
Account size: 261 bytes (8-byte discriminator plus 253-byte account data).

| Offset | Size | Field |
|---:|---:|---|
| 0 | 8 | Anchor discriminator |
| 8 | 32 | `contract_id` |
| 40 | 32 | `mint` |
| 72 | 32 | `depositor` (buyer) |
| 104 | 32 | `beneficiary` (seller) |
| 136 | 32 | `arbitrator` |
| 168 | 32 | `token_program` |
| 200 | 8 | `amount_minor`, little-endian `u64` |
| 208 | 8 | `due_at`, little-endian `i64` |
| 216 | 8 | `review_period_secs`, little-endian `i64` |
| 224 | 8 | `dispute_timeout_secs`, little-endian `i64` |
| 232 | 8 | `disputed_at`, little-endian `i64`; zero before a dispute |
| 240 | 8 | `buyer_allocation`, little-endian `u64` |
| 248 | 8 | `seller_allocation`, little-endian `u64` |
| 256 | 1 | `status` |
| 257 | 1 | `settlement` |
| 258 | 1 | `buyer_claimed` |
| 259 | 1 | `seller_claimed` |
| 260 | 1 | PDA bump |

Status values: 0 `Accepted`, 1 `Funded`, 2 `Delivered`, 3 `Confirmed`,
4 `Disputed`, 5 `AwaitingClaims`, 6 `PartiallySettled`, 7 `Settled`,
8 `Cancelled`.

Settlement values: 0 `None`, 1 `BuyerConfirmed`, 2 `MutualCancel`,
3 `ArbitratorRelease`, 4 `ArbitratorRefund`, 5 `ArbitratorPartial`,
6 `ExpiredUnconfirmed`, 7 `ExpiredArbitrator`.

Configured periods must be between 60 seconds and 90 days. `due_at` must be
in the future when the escrow is initialized.

## Instructions

Instruction discriminators are the first 8 bytes of
SHA-256(`global:<instruction_name>`). Accounts are listed in Anchor order.
`s` means signer; `w` means writable.

| Instruction | Discriminator | Ordered accounts |
|---|---|---|
| `initialize` | `afaf6d1f0d989bed` | escrow w, mint, vault w, depositor sw, beneficiary, arbitrator, token program, associated-token program, system program |
| `deposit` | `f223c68952e1f2b6` | escrow w, mint, depositor token account w, vault w, depositor s, token program |
| `deliver` | `fa83de39d3e5d193` | escrow w, authority s (seller) |
| `confirm_receipt` | `cb245073f90c8daa` | escrow w, authority s (buyer) |
| `open_dispute` | `8919637717dfa12a` | escrow w, authority s (buyer or seller) |
| `decide` | `7b7db87df92b710f` | escrow w, vault w, mint, arbitrator s, token program |
| `expire` | `f353cd3a39c9f792` | escrow w, vault w, mint, authority s (buyer or seller), token program |
| `release` | `fdf90fce1c7fc1f1` | escrow w, mint, vault w, seller ATA w, authority s (buyer or seller), token program |
| `claim` | `3ec6d6c1d59f6cd2` | escrow w, mint, vault w, destination w, claimant s, token program |
| `cancel` | `e8dbdf29dbecdcbe` | escrow w, mint, vault w, buyer ATA w, depositor s, beneficiary s, token program |
| `close_escrow` | `8bab5e92bf5b9032` | escrow w, mint, vault w, depositor s, token program |

`open_dispute` is allowed only while the escrow is `Funded` or `Delivered`.
After `confirm_receipt` changes the state to `Confirmed`, disputes are no
longer accepted.

`initialize` arguments: `contract_id[32]`, `amount_minor u64`, `due_at i64`,
`review_period_secs i64`, `dispute_timeout_secs i64`.

`decide` arguments: `decision u8` (`0` Release, `1` Refund, `2` Partial),
`buyer_amount u64`, and `seller_amount u64`.

- Release requires buyer `0`, seller `amount_minor`.
- Refund requires buyer `amount_minor`, seller `0`.
- Partial requires both amounts greater than zero and their exact sum equal to
  `amount_minor`.
- `decide` records the allocation and performs no token transfer.

`expire` takes no arguments. For `Funded` or `Delivered`, it requires
`due_at + review_period_secs` to have passed. For `Disputed`, it requires
`disputed_at + dispute_timeout_secs` to have passed. It records a full buyer
allocation and transfers no tokens. `Confirmed` cannot expire.

## Claims and closure

- `release` transfers the full escrow amount to the seller after buyer receipt
  confirmation and marks the escrow `Settled`.
- `claim` is available after `decide` or `expire`. The signer must be the
  buyer or seller, can claim only their own positive allocation, and can claim
  only once to their own associated token account.
- Unclaimed allocations remain in the vault. There is no second deadline that
  reassigns them.
- `cancel` is allowed only in `Accepted`, before funding, with an empty vault.
  Both buyer and seller must sign; cancellation does not transfer tokens.
- `close_escrow` is allowed in `Accepted`, `Settled`, or `Cancelled` only when
  the vault is empty. The program emits `EscrowClosed` before closing it.

## Verification notes

The API verifier checks the Program ID, contract ID digest, derived PDA,
instruction discriminator, ordered account addresses, required signers,
instruction arguments, RPC transaction status/result, and the resulting
escrow account state. It additionally checks exact SPL balance deltas for
`deposit`, `release`, and `claim`, and requires no vault balance change for
instructions that should not transfer funds. This backend verification is
defense in depth; the program's on-chain constraints remain essential.

The current Devnet and local source artifacts are 348,608 bytes and have
SHA-256
`85fd673a66187dacb889ae73c13d64d1138dde0ddc478458a94c193da58cb1f4`. The
downloaded Devnet artifact matches the local source build byte-for-byte. The
upgrade was confirmed in slot `527539264` by transaction
`5sVzMzCVRq3PNw9RKUGZMqDGRQZierzf8USt9KvA9qFmnHM5tRwxyJcTc3oL9Jqe1xhQ6JqFpdQXJnRBeBx33d65`.
This verifies the deployed code, not an end-to-end financial workflow.
