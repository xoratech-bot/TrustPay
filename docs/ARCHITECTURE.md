# Architecture

## Composants

- Frontend séparé : consommation de l'API et signature des transactions.
- API : comptes de démonstration par wallet, contrats, autorisation par ressource, preuves et vérification RPC.
- Solana : source de vérité des fonds et des états du programme escrow.
- PostgreSQL : modèle durable prévu pour les métadonnées, confirmations et audit.
- OpenAPI et types partagés : contrat d'intégration commun.

## Flux financier

1. Création en `DRAFT`.
2. Acceptations cryptographiques de la version exacte et du même `termsHash`; passage à `ACCEPTED`.
3. Les transactions `initialize` puis `deposit` sont construites et signées côté wallet acheteur.
4. Le backend vérifie auprès de Devnet la signature, les comptes, le PDA, l'instruction, les montants et l'état final.
5. Après confirmation, l'état passe à `FUNDED`.
6. Livraison confirmée : `DELIVERED`; réception acheteur : `CONFIRMED`.
7. Une libération normale transfère la totalité au vendeur.
8. Un litige passe à `DISPUTED`; l'arbitre utilise `decide` pour enregistrer `release`, `refund` ou `partial` sans transfert.
9. Chaque bénéficiaire utilise `claim` pour réclamer uniquement son allocation une fois.

## Responsabilité des fonds

Le backend ne possède jamais les clés privées. Le programme Anchor détient les fonds dans un vault SPL associé au PDA escrow. Les instructions vérifient les signers, les PDA, le mint, les montants et les transitions d'état.
