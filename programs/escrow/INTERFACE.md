# Contrat d'interface du programme escrow

Programme : `FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW`

Ce document décrit le programme dans `programs/escrow/src/lib.rs`. Il ne modifie
pas le contrat partagé. Le vérificateur de `apps/api/src/solana.ts` est aligné
sur le compte de 261 octets, ses statuts et ses instructions; il doit néanmoins
être revalidé contre l'IDL et un programme SBF construit depuis ces sources.

## Seeds

```text
["escrow", contract_id_32]
contract_id_32 = SHA-256( UTF-8( contract_id_api ) )
```

Pas de préfixe, pas de mint, pas de bump dans les seeds. Le coffre est l'ATA
du PDA pour le mint et le token program enregistrés.

Vecteur :

```text
contract_id_api = 11111111-1111-4111-8111-111111111111
contract_id_32  = bd7662a5eeb41614e720d477abfcb2272e19a8a70a93b7e3bc8560d44ad326e9
pda             = aMzeFug91Bmydwzhh6h7QcL2bhTVzmmj9Ki2s5N7XN7
bump            = 255
```

## Compte Escrow

Discriminateur : SHA-256(`account:Escrow`)[:8] = `1fd57bbbba16da9b`.
Taille : 261 octets (8 + 253).

| Offset | Taille | Champ |
|---:|---:|---|
| 0 | 8 | discriminateur |
| 8 | 32 | contract_id |
| 40 | 32 | mint |
| 72 | 32 | depositor (acheteur) |
| 104 | 32 | beneficiary (vendeur) |
| 136 | 32 | arbitrator |
| 168 | 32 | token_program |
| 200 | 8 | amount_minor, u64 LE |
| 208 | 8 | due_at, i64 LE |
| 216 | 8 | review_period_secs, i64 LE |
| 224 | 8 | dispute_timeout_secs, i64 LE |
| 232 | 8 | disputed_at, i64 LE, 0 tant qu'aucun litige |
| 240 | 8 | buyer_allocation, u64 LE |
| 248 | 8 | seller_allocation, u64 LE |
| 256 | 1 | status |
| 257 | 1 | settlement |
| 258 | 1 | buyer_claimed, 0 ou 1 |
| 259 | 1 | seller_claimed, 0 ou 1 |
| 260 | 1 | bump |

Statuts : 0 Accepted, 1 Funded, 2 Delivered, 3 Confirmed, 4 Disputed,
5 AwaitingClaims, 6 PartiallySettled, 7 Settled, 8 Cancelled.

Règlements : 0 None, 1 BuyerConfirmed, 2 MutualCancel, 3 ArbitratorRelease,
4 ArbitratorRefund, 5 ArbitratorPartial, 6 ExpiredUnconfirmed,
7 ExpiredArbitrator.

Les délais configurables sont entre 60 secondes et 90 jours. `due_at` doit
être dans le futur à l'initialisation.

## Instructions

Discriminateur = SHA-256(`global:<nom>`)[:8]. Les comptes suivent l'ordre
des structures Anchor. `s` = signataire, `w` = modifiable.

| Instruction | Discriminateur | Comptes |
|---|---|---|
| initialize | `afaf6d1f0d989bed` | escrow w, mint, vault w, depositor sw, beneficiary, arbitrator, token_program, associated_token_program, system_program |
| deposit | `f223c68952e1f2b6` | escrow w, mint, depositor_token w, vault w, depositor s, token_program |
| deliver | `fa83de39d3e5d193` | escrow w, authority s (vendeur) |
| confirm_receipt | `cb245073f90c8daa` | escrow w, authority s (acheteur) |
| open_dispute | `8919637717dfa12a` | escrow w, authority s (acheteur ou vendeur) |
| decide | `7b7db87df92b710f` | escrow w, vault w, mint, arbitrator s, token_program |
| expire | `f353cd3a39c9f792` | escrow w, vault w, mint, authority s (acheteur ou vendeur), token_program |
| release | `fdf90fce1c7fc1f1` | escrow w, mint, vault w, seller_ata w, authority s (acheteur ou vendeur), token_program |
| claim | `3ec6d6c1d59f6cd2` | escrow w, mint, vault w, destination w, claimant s, token_program |
| cancel | `e8dbdf29dbecdcbe` | escrow w, mint, vault w, buyer_ata w, depositor s, beneficiary s, token_program |
| close_escrow | `8bab5e92bf5b9032` | escrow w, mint, vault w, depositor s, token_program |

`initialize` : `contract_id[32]`, `amount_minor u64`, `due_at i64`,
`review_period_secs i64`, `dispute_timeout_secs i64`.

`decide` : `decision u8` (0 Release, 1 Refund, 2 Partial), puis
`buyer_amount u64`, `seller_amount u64`. Release exige 0 / montant.
Refund exige montant / 0. Partial exige deux montants non nuls dont la
somme est exactement `amount_minor`. Aucun transfert.

`expire` n'a pas d'argument. Elle n'est acceptée que pour Funded ou
Delivered après `due_at + review_period_secs`, ou pour Disputed après
`disputed_at + dispute_timeout_secs`. Elle écrit une allocation acheteur
de 100 % et ne transfère rien. Confirmed ne peut pas expirer.

## Réclamations

- `release` envoie 100 % au vendeur et passe à Settled.
- `cancel` est uniquement permis dans `Accepted`, avant tout financement, et
  exige les signatures du déposant et du bénéficiaire ainsi qu'un vault vide.
  Il ne transfère rien. Après financement, l'annulation est refusée; un
  remboursement passe par une allocation d'arbitrage ou l'expiration suivie
  d'une réclamation par l'acheteur.
- Après `decide` ou `expire`, chaque partie retire seulement son allocation,
  une seule fois, vers sa propre ATA. Les fonds non réclamés restent dans
  le coffre. Il n'y a pas de second délai qui les réattribue.
- `close_escrow` exige Accepted, Settled ou Cancelled, et un coffre à
  zéro. L'événement `EscrowClosed` est émis avant la suppression du compte.

## Écart avec le vérificateur actuel

`deriveChainContractId` et `deriveEscrowAddress` produisent le même PDA.
Le décodeur du compte, les indices de statut et l'instruction `refund`
(absente : le remboursement est `cancel`, `expire` puis `claim`, ou
`decide` Refund puis `claim`) ne correspondent pas à ce programme.
