# TrustPay

TrustPay est un MVP d'escrow contractuel sur Solana Devnet. Il couvre la création de contrat, l'acceptation des deux parties, le dépôt SPL vérifié, la preuve de livraison, le litige et les décisions d'un arbitre démonstrateur configuré.

Ce dépôt est initialisé le 27 novembre 2026. Il ne contient aucun token réel, aucune clé privée et aucun déploiement mainnet.

## Structure

- `apps/api` : API REST Node.js/TypeScript
- `packages/shared` : types TypeScript canoniques
- `programs/escrow` : programme Anchor
- `docs/openapi.yaml` : contrat API
- `migrations/001_initial.sql` : schéma PostgreSQL de référence
- `docs/` : architecture, modèle de données, sécurité, décisions et statut

## Prérequis vérifiés

- Node.js 26.13.1
- npm 11.20.0
- Rust 1.100.0
- Solana CLI 4.1.2
- Anchor CLI 1.2.1
- PostgreSQL 17.12

## Installation

```bash
npm install
npm run build
cp .env.example apps/api/.env
```

Ne renseignez jamais de seed phrase ou de clé privée dans le fichier `.env`.

## Lancer le backend

```bash
npm run dev:api
curl http://127.0.0.1:3001/api/v1/health
```

L'API de démonstration utilise un dépôt mémoire. Le schéma PostgreSQL reste disponible dans `migrations/`; son branchement durable fait partie de l'intégration suivante.

## Tests

```bash
npm test
npm run build
anchor build
```

Les tests API couvrent l'IDOR, les transitions de dépôt, les litiges, l'autorisation arbitre, les preuves répétées et les signatures répétées.

## Configuration Solana

```bash
solana config set --url devnet
```

Avant déploiement, créez un portefeuille d'équipe hors dépôt, demandez des SOL Devnet et remplissez `SOLANA_ESCROW_PROGRAM_ID` avec le programme déployé.

```bash
anchor build
anchor deploy --provider.cluster devnet
```

Le dépôt ne fournit ni payer, ni clé de programme, ni seed phrase.

## Démonstration

1. Créez un contrat avec `x-user-wallet` défini sur le wallet acheteur ou vendeur.
2. Faites accepter le contrat par les deux wallets.
3. Appelez l'intention de financement.
4. Signez le dépôt SPL sur Devnet.
5. Soumettez la signature à la confirmation; le backend interroge directement le RPC.
6. Déclarez une livraison, puis confirmez-la côté acheteur.
7. Vérifiez une libération ou ouvrez un litige.

Une réponse HTTP ne prouve pas une transaction. Seule une signature confirmée obtenue auprès du RPC peut changer l'état financier.
