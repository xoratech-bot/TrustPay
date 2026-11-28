# Correspondance provisoire API / Anchor

Document de travail décrivant le code présent, non canonique. Il ne remplace ni
OpenAPI ni les types partagés. Les changements de contrat partagé doivent être
coordonnés avant intégration frontend.

## Routes API

Les routes privées utilisent `Authorization: Bearer <accessToken>`. Le wallet
est tiré de la session vérifiée; `x-user-wallet` n'est pas une identité.
Les succès retournent les objets directement, sans enveloppe `data`; les
erreurs utilisent `{ error: { code, message, details, requestId } }`.

| Route | Requête | Résultat |
|---|---|---|
| `GET /api/v1/health` | — | état du service et réseau |
| `POST /api/v1/auth/challenge` | `{ walletAddress }` | nonce, message exact à signer, expiration |
| `POST /api/v1/auth/verify` | `{ walletAddress, nonce, signature }` | bearer aléatoire et expiration |
| `POST /api/v1/auth/logout` | — | révocation de la session |
| `POST /api/v1/contracts` | termes, `amountMinor`, wallets, mint, échéance | contrat `DRAFT` et `termsHash` canonique |
| `GET /api/v1/contracts` | — | contrats de l'utilisateur |
| `GET /api/v1/contracts/:contractId` | — | contrat, événements et preuves |
| `POST /api/v1/contracts/:contractId/accept` | `{ acceptedVersion, termsHash, signature? }` | acceptation versionnée |
| `POST /api/v1/contracts/:contractId/funding-intent` | — | PDA, mint, vault, comptes et instructions `initialize`, `deposit` |
| `POST /api/v1/contracts/:contractId/transactions/confirm` | `{ signature, operation, escrowPda? }` | vérifie la transaction puis persiste la confirmation |
| `POST /api/v1/contracts/:contractId/delivery` | preuve de livraison | preuve API; action Anchor `deliver` encore requise |
| `POST /api/v1/contracts/:contractId/confirm-completion` | — | intention API; action Anchor `confirm_receipt` encore requise |
| `POST /api/v1/contracts/:contractId/disputes` | `{ reason }` | litige API; action `open_dispute` encore requise |
| `GET /api/v1/contracts/:contractId/disputes` | — | litige et preuves |
| `POST /api/v1/disputes/:disputeId/evidence` | preuve | preuve rattachée au litige |
| `POST /api/v1/disputes/:disputeId/decision` | décision et allocations partielles optionnelles | décision API; action `decide` encore requise, aucun transfert |

`amountMinor` et allocations sont des entiers décimaux en unités minimales.
Pour `partial`, les deux allocations sont requises, non nulles et leur somme
doit être exactement le montant du contrat. `release` alloue tout au vendeur;
`refund` alloue tout à l'acheteur. Chaque bénéficiaire doit soumettre sa propre
transaction `claim`; l'API ne permet pas de réclamer pour l'autre wallet.

La confirmation de toute instruction passe par la route générique
`transactions/confirm`. Opérations admises : `initialize`, `deposit`,
`deliver`, `confirm_receipt`, `open_dispute`, `decide`, `expire`, `release`,
`claim`, `cancel`, `close_escrow`. Il n'existe pas de route dédiée `claim`.
Chaque signature est réservée de façon unique; sa réutilisation pour un autre
contrat ou une autre opération est refusée.

## États et transitions

`DRAFT` et `PENDING_ACCEPTANCE` sont des états API sans compte escrow.
Après les deux acceptations, le backend est `ACCEPTED`; `initialize` crée le
compte Anchor en `Accepted`. La progression confirmée par le vérificateur est :

| Événement confirmé | État API | État Anchor |
|---|---|---|
| `initialize` | `ACCEPTED` | `Accepted` |
| `deposit` | `FUNDED` | `Funded` |
| `deliver` | `DELIVERED` | `Delivered` |
| `confirm_receipt` | `CONFIRMED` | `Confirmed` |
| `open_dispute` | `DISPUTED` | `Disputed` |
| `decide` ou `expire` | `AWAITING_CLAIMS` | `AwaitingClaims` |
| première allocation réclamée | `PARTIALLY_SETTLED` | `PartiallySettled` |
| toutes les allocations réclamées, ou `release` | `SETTLED` | `Settled` |
| `cancel` mutuel avant financement | `CANCELLED` | `Cancelled` |
| `close_escrow` | inchangé | compte fermé |

Les routes de preuve de livraison, de réception, de litige et de décision
peuvent enregistrer une intention ou une donnée API avant sa transaction
Anchor. Elles ne constituent pas une preuve de l'état ni du mouvement de fonds
on-chain. La persistance de la transaction confirmée est le point de contrôle
pour les états financiers.

## Instructions et comptes Anchor

Programme déclaré : `FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW`.
PDA : `find_program_address([b"escrow", SHA-256(UTF-8(UUID canonique))],
program_id)`. Le vault est l'ATA du PDA pour le mint et le Token Program.

| Instruction | Comptes (ordre Anchor) | Signataire(s) | Contrôles métier |
|---|---|---|---|
| `initialize` | escrow, mint, vault, depositor, beneficiary, arbitrator, token program, ATA program, system program | acheteur/déposant | identifiant, montant u64, échéances, mint sans extensions interdites, wallets distincts |
| `deposit` | escrow, mint, depositor ATA, vault, depositor, token program | acheteur | montant exact vers le vault |
| `deliver` / `confirm_receipt` | escrow, authority | vendeur / acheteur | `Funded → Delivered → Confirmed` |
| `open_dispute` | escrow, authority | acheteur ou vendeur | depuis `Funded`, `Delivered` ou `Confirmed` |
| `decide` | escrow, vault, mint, arbitrator, token program | arbitre | allocations persistées, aucun transfert |
| `expire` | escrow, vault, mint, authority, token program | acheteur ou vendeur | délai Anchor écoulé, allocation totale acheteur, aucun transfert |
| `release` | escrow, mint, vault, seller ATA, authority, token program | acheteur ou vendeur | depuis `Confirmed`, transfert total vendeur |
| `claim` | escrow, mint, vault, destination, claimant, token program | bénéficiaire réclamant | destination ATA du signataire, allocation propre, une seule fois |
| `cancel` | escrow, mint, vault, buyer ATA, depositor, beneficiary, token program | acheteur et vendeur | uniquement `Accepted`, vault vide; aucune annulation unilatérale |
| `close_escrow` | escrow, mint, vault, depositor, token program | acheteur | `Accepted`, `Settled` ou `Cancelled`, vault vide |

Le compte `Escrow` occupe 261 octets. Les offsets sont documentés dans
[INTERFACE.md](../../programs/escrow/INTERFACE.md). Le vérificateur compare le
program ID, les discriminateurs Anchor, le PDA, les comptes ordonnés, les
signataires requis, les arguments, le statut de signature et le résultat RPC.
Il vérifie aussi l'état du compte escrow et les deltas exacts des soldes token
pour `deposit`, `release` et `claim`; pour les opérations sans transfert, le
delta du vault doit être nul. Ce contrôle backend ne remplace pas les
contraintes de sécurité du programme.

La décision devient `frozen_on_chain` uniquement après confirmation de
`decide`. Les allocations et les signatures de réclamation sont enregistrées
dans PostgreSQL. Les fonds non réclamés restent dans le vault; le programme
n'impose pas de seconde échéance de réattribution.

## Migrations PostgreSQL

`001_initial.sql` reste la migration historique. Les évolutions sont
forward-only : `002_backend_consolidation.sql` ajoute le schéma backend,
convertit les montants vers `NUMERIC(20,0)`, remplit le wallet créateur et
calcule l'identifiant SHA-256 on-chain des contrats déjà présents;
`003_onchain_workflow.sql` ajoute les états Anchor, allocations et opérations
de claims. La migration 002 requiert l'extension PostgreSQL `pgcrypto` dans le
schéma `public`. Le runner sérialise les migrations avec un verrou consultatif
et compare les checksums SHA-256 des fichiers déjà enregistrés.

Une base historique sans `schema_migrations` doit être inspectée et baselinée
explicitement avant déploiement; le runner ne peut pas déduire quelles
migrations ont réellement été appliquées. Les tests d'intégration automatisés
rejouent les migrations sur un schéma temporaire PostgreSQL; ils ne remplacent
pas un test de mise à niveau sur une copie d'une base de production.

## Limites d'intégration

- L'API est configurée pour Devnet; un genesis hash différent rend la
  vérification indisponible.
- La vérification a été testée avec RPC simulé et avec PostgreSQL local. Aucun
  validateur Solana réel n'a encore validé ce parcours dans cette session.
- Le programme `Anchor` doit encore être compilé en SBF et ses tests de flux
  exécutés avec un ELF à jour avant de déclarer l'intégration prête.
- Confirmer l'IDL, le program ID déployé, les paramètres d'initialisation et
  les résultats de tests Anchor avant tout usage Devnet.
