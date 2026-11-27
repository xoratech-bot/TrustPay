# Architecture

## Composants

- Frontend séparé : consommation de l'API et signature des transactions.
- API : comptes de démonstration par wallet, contrats, autorisation par ressource, preuves et vérification RPC.
- Solana : source de vérité des fonds et des états du programme escrow.
- PostgreSQL : modèle durable prévu pour les métadonnées, confirmations et audit.
- OpenAPI et types partagés : contrat d'intégration commun.

## Flux financier

1. Création en `DRAFT`.
2. Acceptation exacte de la version 1; passage à `PENDING_ACCEPTANCE`, puis `ACCEPTED`.
3. La transaction de dépôt est construite côté frontend et signée par l'acheteur.
4. Le backend vérifie la signature auprès de Devnet.
5. Après confirmation, l'état passe à `FUNDED`.
6. Livraison déclarée : `DELIVERED`.
7. Confirmation acheteur + signature de libération : `RELEASED`.
8. Litige : `DISPUTED`; aucune libération normale n'est autorisée.
9. Décision arbitre enregistrée; une signature de remboursement ou libération peut clôturer l'état.

## Responsabilité des fonds

Le backend ne possède jamais les clés privées. Le programme Anchor détient les fonds dans un vault SPL associé au PDA escrow. Les instructions vérifient les signers, les PDA, le mint, les montants et les transitions d'état.
