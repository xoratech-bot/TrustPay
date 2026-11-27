# Modèle de données

Le fichier `migrations/001_initial.sql` définit le modèle PostgreSQL de référence.

- `users` : identité publique et wallet.
- `contracts` : conditions, parties, montant entier, mint, échéance, statut et signatures.
- `acceptances` : une acceptation par wallet pour une version de contrat.
- `transaction_confirmations` : déduplication des signatures Solana.
- `evidence` : références de livraison ou preuve.
- `disputes` : dossier, arbitre, décision et date.
- `audit_events` : journal métier sans secret.

Tous les montants sont stockés en `TEXT` sous forme d'entier décimal, afin d'éviter les conversions flottantes. Les dates PostgreSQL sont en UTC/Timestamptz.
