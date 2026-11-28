# Sécurité

## Contrôles implémentés

- Authentification cryptographique wallet par challenge à usage unique.
- Sessions opaques persistées avec expiration et révocation.
- Validation Zod côté serveur.
- Montants en chaînes d'entiers.
- Vérification directe des signatures par RPC Solana.
- Déduplication des signatures déjà confirmées.
- Vérification des états avant chaque transition financière.
- Arbitre configuré séparément et autorisation explicite.
- Aucune clé privée, seed phrase ou secret dans le dépôt.

## Limites actuelles

- Le programme est déployé sur Devnet; aucune transaction financière de démonstration n'a été réalisée dans cette session.
- Le backend ne construit pas lui-même une transaction finale et ne possède pas les clés des parties.
- Les preuves restent des références; elles ne prouvent pas seules la conformité matérielle d'un livrable.
- Le rate limiter mémoire doit être remplacé par un magasin partagé pour un déploiement horizontal.
- Une base PostgreSQL historique doit être baselinée explicitement avant migration en production.
