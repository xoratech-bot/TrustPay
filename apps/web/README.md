# TrustPay Web

The TrustPay web application is a TanStack Start frontend for the wallet-authenticated TrustPay API.
English is the default interface language; French is also available.

## Local development

Install dependencies and configure the API URL:

```sh
cd apps/web
npm ci
cp .env.example .env
npm run dev
```

The frontend defaults to `http://127.0.0.1:3001`. Set `VITE_TRUSTPAY_API_URL` in `.env` to the
API base URL when it runs elsewhere. Configure the API's `CORS_ORIGINS` to include the exact
frontend origin shown by the Vite development server.

Run the frontend checks with:

```sh
npm test
npm run lint
npm run build
```

## API and wallet workflow

The Live workspace uses only the routes defined in `../../docs/openapi.yaml`. Phantom signs the
one-time challenge from `/api/v1/auth/challenge`; the resulting bearer session is kept in memory
and revoked through `/api/v1/auth/logout`.
Phantom is currently used for message signatures (authentication and agreement acceptance), not
for Solana transactions. The frontend has no transaction builder or `signTransaction` /
`signAndSendTransaction` integration.

Contracts, acceptances, evidence, dispute records, decisions, funding intents, and transaction
confirmations use the corresponding `/api/v1` routes. Contract amounts are sent as integer strings
in token minor units. No token decimals, mint metadata, party names, or arbitrator identity are
invented by the frontend.

## Workflow limitations

The API returns funding parameters and verifies transactions that have already been submitted.
It does not build, sign, or submit Solana transactions. Therefore initialize/deposit, deliver,
receipt confirmation, dispute opening, arbitration execution, release, and individual claims still
require a compatible on-chain transaction flow. The UI distinguishes API records and intents from
confirmed on-chain state. Each beneficiary must submit and confirm their own `claim` transaction
through the generic transaction-confirmation route; there is no dedicated claim endpoint.

The older dashboard and contract preview screens still contain fictional sample data and remain
explicitly labeled as preview/demo screens. Use **Live workspace** for authenticated API records.
