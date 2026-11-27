# Sécurité

## Contrôles implémentés ou prévus

- En-tête de wallet de démonstration et contrôle d'appartenance sur chaque ressource.
- Validation Zod côté serveur.
- Montants en chaînes d'entiers.
- Vérification directe des signatures par RPC Solana.
- Déduplication des signatures déjà confirmées.
- Vérification des états avant chaque transition financière.
- Arbitre configuré séparément et autorisation explicite.
- Aucune clé privée, seed phrase ou secret dans le dépôt.

## Limites actuelles

- Le stockage API est mémoire et doit être remplacé par PostgreSQL pour toute persistance.
- L'authentification `x-user-wallet` est un mécanisme de démonstration, pas une preuve cryptographique d'identité. Une production doit vérifier une signature wallet/session.
- Le funding-intent ne construit pas encore automatiquement la transaction.
- Le programme utilise une PDA placeholder jusqu'au déploiement Devnet et reste à auditer.
- Le partage partiel est explicitement refusé par le programme MVP.
- Les preuves sont des références: elles ne prouvent pas seules la conformité d'un livrable.
