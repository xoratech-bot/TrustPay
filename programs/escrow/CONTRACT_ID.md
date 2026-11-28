# Encodage du `contract_id` et seeds du PDA

Convention du PDA. Le helper `deriveChainContractId` puis
`deriveEscrowAddress` dans `apps/api/src/solana.ts` produit la même adresse.
Le vérificateur API décode désormais le compte de 261 octets et les statuts du
programme courant. Le détail ABI est dans `INTERFACE.md`; valider l'IDL et le
programme SBF construit avant l'intégration Devnet.

L'encodage n'est pas `SHA-256("trustpay:contract:" + uuid)`. Aucun préfixe
n'est ajouté.

## Seeds

```text
["escrow", contract_id_32]
```

- `escrow` est le texte ASCII de 6 octets, sans préfixe de longueur.
- `contract_id_32` fait exactement 32 octets.
- Le mint, les wallets et le bump ne font pas partie des seeds.
- Le bump stocké est le bump canonique retourné par `findProgramAddress`.

Adresse du programme Devnet déclarée :

```text
FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW
```

## Encodage `sha256-utf8-v1`

```text
contract_id_32 = SHA-256( UTF-8( contract_id_api ) )
```

`contract_id_api` est l'identifiant texte du contrat, exactement tel qu'il est
stocké par l'API. Pour un UUID, cela veut dire 36 caractères, minuscules, avec
les tirets. Ne pas retirer les tirets, ne pas passer en majuscules, ne pas
ajouter le mint ou un préfixe.

Vecteur de test :

```text
contract_id_api = 11111111-1111-4111-8111-111111111111
contract_id_32  = bd7662a5eeb41614e720d477abfcb2272e19a8a70a93b7e3bc8560d44ad326e9
pda             = aMzeFug91Bmydwzhh6h7QcL2bhTVzmmj9Ki2s5N7XN7
bump            = 255
```

## TypeScript

```ts
import { createHash } from "crypto";
import { PublicKey } from "@solana/web3.js";

export const ESCROW_PROGRAM_ID = new PublicKey(
  "FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW"
);

export function contractIdSeed(contractId: string): Buffer {
  return createHash("sha256").update(Buffer.from(contractId, "utf8")).digest();
}

export function deriveEscrowAddress(contractId: string): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("escrow"), contractIdSeed(contractId)],
    ESCROW_PROGRAM_ID
  )[0];
}
```

Le coffre des jetons est l'ATA de ce PDA pour le mint enregistré et le token
program enregistré à l'initialisation.
