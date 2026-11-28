# Contract ID Encoding and Escrow PDA Seeds

This document defines the PDA derivation shared by the API, client, and
Anchor program. The helpers `deriveChainContractId` and
`deriveEscrowAddress` in `apps/api/src/solana.ts` implement this convention.

The hash input is **not** `SHA-256("trustpay:contract:" + uuid)`. No prefix is
added.

## Seeds

```text
["escrow", contract_id_32]
```

- `escrow` is the six-byte ASCII seed.
- `contract_id_32` is exactly 32 bytes.
- The mint, wallets, and bump are not seeds.
- Store the canonical bump returned by `findProgramAddress`.

Devnet program ID:

```text
FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW
```

## `sha256-utf8-v1` encoding

```text
contract_id_32 = SHA-256(UTF-8(contract_id_api))
```

`contract_id_api` is the exact contract ID string stored by the API. For a
UUID, it is the 36-character lowercase representation with hyphens. Do not
remove hyphens, change case, append the mint, or add a prefix.

Test vector:

```text
contract_id_api = 11111111-1111-4111-8111-111111111111
contract_id_32  = bd7662a5eeb41614e720d477abfcb2272e19a8a70a93b7e3bc8560d44ad326e9
pda             = aMzeFug91Bmydwzhh6h7QcL2bhTVzmmj9Ki2s5N7XN7
bump            = 255
```

## TypeScript example

```ts
import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";

const ESCROW_PROGRAM_ID = new PublicKey(
  "FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW"
);

function contractIdSeed(contractId: string): Buffer {
  return createHash("sha256").update(contractId, "utf8").digest();
}

function deriveEscrowAddress(contractId: string): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("escrow"), contractIdSeed(contractId)],
    ESCROW_PROGRAM_ID
  )[0];
}
```

The token vault is the associated token account of this PDA for the mint and
token program recorded during escrow initialization.
