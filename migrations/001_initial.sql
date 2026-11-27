CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  display_name TEXT NOT NULL,
  wallet_address TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS contracts (
  id UUID PRIMARY KEY,
  creator_id UUID NOT NULL REFERENCES users(id),
  buyer_wallet TEXT NOT NULL,
  seller_wallet TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_minor TEXT NOT NULL CHECK (amount_minor ~ '^[1-9][0-9]*$'),
  token_mint TEXT NOT NULL,
  network TEXT NOT NULL DEFAULT 'devnet',
  due_at TIMESTAMPTZ NOT NULL,
  acceptance_criteria TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL,
  escrow_pda TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS acceptances (
  contract_id UUID NOT NULL REFERENCES contracts(id),
  party_wallet TEXT NOT NULL,
  accepted_version INTEGER NOT NULL,
  signature_reference TEXT,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (contract_id, party_wallet)
);

CREATE TABLE IF NOT EXISTS transaction_confirmations (
  contract_id UUID NOT NULL REFERENCES contracts(id),
  signature TEXT NOT NULL PRIMARY KEY,
  operation TEXT NOT NULL,
  on_chain_confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS evidence (
  id UUID PRIMARY KEY,
  contract_id UUID NOT NULL REFERENCES contracts(id),
  submitted_by TEXT NOT NULL,
  type TEXT NOT NULL,
  storage_reference TEXT NOT NULL,
  content_hash TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS disputes (
  id UUID PRIMARY KEY,
  contract_id UUID NOT NULL REFERENCES contracts(id),
  opened_by TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL,
  assigned_arbitrator TEXT,
  decision TEXT,
  decided_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS audit_events (
  id UUID PRIMARY KEY,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);
