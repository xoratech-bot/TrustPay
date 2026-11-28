# État réel

Dernière mise à jour: 28 novembre 2026.

## Réalisé et vérifié

- Backend PostgreSQL transactionnel consolidé, migrations 002-004 incluses.
- Authentification wallet par challenge Ed25519, sessions persistées et acceptations signées.
- Vérificateur Solana basé sur `@solana/web3.js`, PDA/ATA, instructions Anchor, signataires, soldes SPL et état on-chain.
- Arbitrage à deux étapes, allocations partielles, réclamations individuelles et annulation mutuelle.
- Programme Anchor compilé en SBF. Les tests Rust/Anchor couvrent 11 flux critiques.
- PostgreSQL local : 34 tests API/passent avec la base de test.
- Programme installé sur Solana Devnet :
  - Program ID : `FPLLeb8QKhUCxEh7z3KZWq4rPT7ViZDf1TJZyXRzBxrW`
  - Autorité : `3ggQ9B2egfgvMuu4mDg7opYeVc91sjSYfDRxyrabC17B`
  - ELF déployé vérifié égal à l’artefact local par taille et SHA-256.

## À valider avant démonstration

- Parcours financier complet sur un validateur ou un RPC Devnet, avec des comptes et des mints de démonstration.
- Signature de transaction exacte de l’opération de déploiement si elle doit être publiée.
- Mise en évidence finale du frontend ou du script constructeurs pour les transactions SPL.
- Révision de déploiement multi-instance du rate limiter si l’API devient publique.
