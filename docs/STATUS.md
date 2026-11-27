# État réel

Dernière mise à jour: 27 novembre 2026.

## Réalisé

- Dépôt Git vide audité.
- Outils Node, Rust, Solana, Anchor et PostgreSQL vérifiés.
- Structure backend, contrats partagés, OpenAPI et migration PostgreSQL créés.
- Routes API MVP implémentées.
- Vérificateur de signature RPC Devnet ajouté.
- Contrôles IDOR, idempotence et états ajoutés.
- Programme Anchor minimal créé.
- Tests API négatifs ajoutés.
- `npm run build` passe.
- `npm test` passe: 3 tests API couvrant autorisations, litiges et idempotence.
- `cargo check -p escrow` passe après correction d'un emprunt mutable.
- `anchor build` n'a pas pu être terminé dans cette session à cause du gestionnaire local Solana/Agave; la compilation native Rust est validée.

## À prouver

- Compilation Anchor SBF avec Platform Tools locale.
- Déploiement Devnet avec programme ID réel.
- Persistance PostgreSQL.
- Construction et signature complète de la transaction SPL côté frontend.
- Démonstration répétée de dépôt/libération/remboursement.
