# TrustPay API

Backend REST Node.js/TypeScript pour le MVP TrustPay. Les métadonnées sont persistées dans PostgreSQL; les fonds et les transitions escrow sont validés sur Solana Devnet. Le serveur ne reçoit ni ne conserve de clé privée.

## Démarrage local

```bash
cp apps/api/.env.example apps/api/.env
```

Créez un rôle et une base PostgreSQL dédiés hors production, puis définissez `DATABASE_URL` dans `apps/api/.env`. Le rôle de migration doit pouvoir créer les tables et l'extension `pgcrypto` dans `public`. En production, appliquez les migrations avec un rôle de déploiement séparé et retirez ces droits au compte runtime.

```bash
npm install
npm run migrate --workspace @trustpay/api
npm run dev:api
curl http://127.0.0.1:3001/api/v1/health
```

Le backend refuse de démarrer sans `DATABASE_URL`. Les migrations sont explicites, sérialisées par verrou advisory PostgreSQL et enregistrées dans `schema_migrations`; elles ne s'exécutent pas silencieusement au démarrage.

## Configuration

Variables dans `apps/api/.env.example`:

- `DATABASE_URL`, `DATABASE_SSL`, `DB_POOL_MAX`
- `SOLANA_RPC_URL` (Devnet), `SOLANA_ESCROW_PROGRAM_ID`, `SOLANA_ARBITER_WALLET`
- `AUTH_DOMAIN`, `CORS_ORIGINS`, `HOST`, `PORT`, `LOG_LEVEL`

La couche Solana vérifie l'empreinte réseau Devnet avant de confirmer un mint ou une signature. La transaction doit contenir l'instruction Anchor attendue, les comptes/PDA et wallets attendus, les changements exacts de soldes SPL, et l'état final du compte escrow.

## Authentification wallet

1. `POST /api/v1/auth/challenge` avec `{ "walletAddress": "<base58>" }`.
2. Le wallet signe le champ `message` tel quel en UTF-8.
3. `POST /api/v1/auth/verify` avec `walletAddress`, `nonce` et `signature` encodée en Base64.
4. Envoyez `Authorization: Bearer <accessToken>` aux routes privées.
5. `POST /api/v1/auth/logout` révoque la session.

Les challenges expirent en cinq minutes et ne sont consommables qu'une fois. Les sessions opaques ont une durée de douze heures; seule leur empreinte SHA-256 est stockée en base. Les routes d'authentification sont limitées en débit.

## Parcours Devnet

1. Le vendeur ou l'acheteur crée un contrat; le créateur doit être une des deux parties.
2. Acheteur et vendeur acceptent la même version.
3. L'acheteur obtient `funding-intent`, puis construit et signe `initialize` et `deposit`. Le backend fournit les PDA/ATA déterministes; le frontend conserve la responsabilité de signer.
4. `transactions/confirm` est appelé avec `initialize`, puis `deposit`; l'API ne passe à `FUNDED` qu'après vérification de l'état escrow et du transfert exact.
5. Le vendeur ajoute une preuve de livraison, signe `deliver`, puis fait confirmer cette transaction.
6. L'acheteur confirme la réception avec `confirm_receipt`. En l'absence de litige, une partie autorisée soumet `release` et le vendeur reçoit la totalité.
7. En litige, les parties confirment `open_dispute`. L'arbitre enregistre `release`, `refund` ou `partial`, avec deux allocations exactes pour `partial`, puis signe `decide`. Cette étape n'effectue aucun transfert; chaque bénéficiaire réclame ensuite uniquement sa propre part avec `claim`.
8. L'annulation mutuelle `cancel` n'est possible qu'avant financement et requiert les deux signatures. Les délais Anchor peuvent produire une allocation à réclamer avec `expire`.

Les opérations acceptées par la route de confirmation sont `initialize`,
`deposit`, `deliver`, `confirm_receipt`, `open_dispute`, `decide`, `expire`,
`release`, `claim`, `cancel` et `close_escrow`. Chaque signature est réservée
à une seule opération. Voir [INTEGRATION.md](./INTEGRATION.md) pour les comptes,
statuts et transitions détaillés.

## Routes exposées

Les routes produit existantes sont sous `/api/v1`: santé, authentification,
contrats, intention et confirmation de transaction, livraison, réception,
litiges, preuves et décision d'arbitre. OpenAPI et les types partagés restent
à synchroniser séparément.

`GET /api/v1/contracts/{contractId}` retourne le contrat avec son historique d'événements et ses preuves. Les réponses financières restent conditionnées à la vérification Devnet. `202` signifie pending; `503` RPC/DB indisponible; `422` transaction incorrecte; `409` transition métier impossible.

La correspondance de travail des payloads, statuts et comptes Anchor est décrite dans [INTEGRATION.md](./INTEGRATION.md). Elle reste provisoire et ne remplace pas les contrats partagés.

## Tests

```bash
npm test --workspace apps/api
TEST_DATABASE_URL='postgresql:///trustpay_test?host=/var/run/postgresql' npm test --workspace apps/api
npm run build
```

Les tests couvrent l'authentification, les autorisations, les transactions RPC
simulées, l'idempotence, les transitions PostgreSQL, la concurrence, le rollback,
les contraintes, les allocations et la mise à niveau depuis la migration
historique 001. Les tests PostgreSQL sont ignorés si `TEST_DATABASE_URL` est
absent.

## Limites

- Les références de preuve ne valident pas la conformité matérielle d'un livrable.
- Une décision d'arbitre enregistrée dans l'API n'est pas une décision exécutée
  avant la signature `decide` confirmée sur Devnet.
- Les tests backend utilisent des réponses RPC simulées. La vérification contre
  le validateur Devnet réel reste à exécuter avec une transaction de démonstration
  autorisée.
- Le rate limiter utilise le stockage mémoire du processus; en déploiement
  multi-instance, un store partagé doit être configuré avant de compter sur les
  limites comme contrôle global.
- La compilation SBF et les 11 tests Rust/Anchor ont réussi localement. L'ELF
  déployé correspond exactement à l'artefact vérifié. Toute modification Rust
  ultérieure nécessite une nouvelle compilation, vérification et déploiement.
