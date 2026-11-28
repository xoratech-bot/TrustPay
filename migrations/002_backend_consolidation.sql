CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;

ALTER TABLE contracts
  ADD COLUMN IF NOT EXISTS creator_wallet TEXT,
  ADD COLUMN IF NOT EXISTS chain_contract_id VARCHAR(64);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'contracts'
      AND column_name = 'creator_id'
  ) THEN
    EXECUTE '
      UPDATE contracts c
      SET creator_wallet = u.wallet_address
      FROM users u
      WHERE c.creator_wallet IS NULL AND u.id = c.creator_id';
    EXECUTE 'ALTER TABLE contracts ALTER COLUMN creator_id DROP NOT NULL';
  END IF;
END;
$$;

UPDATE contracts
SET chain_contract_id = encode(public.digest(convert_to(id::text, 'UTF8'), 'sha256'), 'hex')
WHERE chain_contract_id IS NULL;

ALTER TABLE contracts
  ALTER COLUMN creator_wallet SET NOT NULL,
  ALTER COLUMN chain_contract_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS contracts_chain_contract_id_idx
  ON contracts (chain_contract_id);
CREATE INDEX IF NOT EXISTS contracts_buyer_created_idx
  ON contracts (buyer_wallet, created_at DESC);
CREATE INDEX IF NOT EXISTS contracts_seller_created_idx
  ON contracts (seller_wallet, created_at DESC);
CREATE INDEX IF NOT EXISTS contracts_creator_created_idx
  ON contracts (creator_wallet, created_at DESC);

ALTER TABLE contracts
  DROP CONSTRAINT IF EXISTS contracts_amount_minor_check,
  DROP CONSTRAINT IF EXISTS contracts_amount_minor_u64_check;
ALTER TABLE contracts
  ALTER COLUMN amount_minor TYPE NUMERIC(20, 0) USING amount_minor::NUMERIC;
ALTER TABLE contracts
  ADD CONSTRAINT contracts_amount_minor_u64_check
    CHECK (amount_minor > 0 AND amount_minor <= 18446744073709551615),
  ADD CONSTRAINT contracts_title_length_check
    CHECK (char_length(title) BETWEEN 3 AND 120),
  ADD CONSTRAINT contracts_description_length_check
    CHECK (char_length(description) BETWEEN 10 AND 5000),
  ADD CONSTRAINT contracts_acceptance_criteria_length_check
    CHECK (char_length(acceptance_criteria) BETWEEN 10 AND 5000),
  ADD CONSTRAINT contracts_version_positive_check CHECK (version > 0),
  ADD CONSTRAINT contracts_parties_differ_check CHECK (buyer_wallet <> seller_wallet);
ALTER TABLE contracts DROP CONSTRAINT IF EXISTS contracts_network_check;
ALTER TABLE contracts
  ADD CONSTRAINT contracts_network_check CHECK (network = 'devnet');

ALTER TABLE contracts DROP CONSTRAINT IF EXISTS contracts_status_check;
ALTER TABLE contracts
  ADD CONSTRAINT contracts_status_check CHECK (status IN (
    'DRAFT', 'PENDING_ACCEPTANCE', 'ACCEPTED', 'FUNDED', 'IN_PROGRESS',
    'DELIVERED', 'CONFIRMED', 'DISPUTED', 'AWAITING_CLAIMS',
    'PARTIALLY_SETTLED', 'SETTLED', 'RELEASED', 'REFUNDED', 'EXPIRED',
    'CANCELLED'
  ));

ALTER TABLE transaction_confirmations
  ADD COLUMN IF NOT EXISTS actor_wallet TEXT;
ALTER TABLE transaction_confirmations
  DROP CONSTRAINT IF EXISTS transaction_confirmations_operation_check;
ALTER TABLE transaction_confirmations
  ADD CONSTRAINT transaction_confirmations_operation_check
    CHECK (operation IN (
      'initialize', 'deposit', 'deliver', 'confirm_receipt', 'open_dispute',
      'decide', 'expire', 'release', 'claim', 'cancel', 'close_escrow', 'refund'
    ));
CREATE INDEX IF NOT EXISTS tx_confirmations_contract_idx
  ON transaction_confirmations (contract_id, created_at);

CREATE TABLE IF NOT EXISTS completion_confirmations (
  contract_id UUID PRIMARY KEY REFERENCES contracts(id) ON DELETE CASCADE,
  buyer_wallet TEXT NOT NULL,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS contract_events (
  id UUID PRIMARY KEY,
  contract_id UUID NOT NULL REFERENCES contracts(id),
  actor_wallet TEXT NOT NULL,
  action TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS contract_events_timeline_idx
  ON contract_events (contract_id, created_at);

CREATE TABLE IF NOT EXISTS auth_challenges (
  nonce UUID PRIMARY KEY,
  wallet_address TEXT NOT NULL,
  message TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS auth_challenges_expiry_idx
  ON auth_challenges (expires_at);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id UUID PRIMARY KEY,
  wallet_address TEXT NOT NULL,
  token_hash BYTEA NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS auth_sessions_expiry_idx
  ON auth_sessions (expires_at) WHERE revoked_at IS NULL;

ALTER TABLE evidence
  ADD COLUMN IF NOT EXISTS dispute_id UUID REFERENCES disputes(id);
CREATE INDEX IF NOT EXISTS evidence_contract_idx
  ON evidence (contract_id, submitted_at);

ALTER TABLE disputes DROP CONSTRAINT IF EXISTS disputes_status_check;
ALTER TABLE disputes
  ADD CONSTRAINT disputes_status_check CHECK (status IN ('OPEN', 'DECIDED', 'EXPIRED'));
CREATE UNIQUE INDEX IF NOT EXISTS disputes_one_open_per_contract
  ON disputes (contract_id) WHERE status = 'OPEN';

ALTER TABLE contracts
  ADD COLUMN IF NOT EXISTS terms_hash TEXT,
  ADD COLUMN IF NOT EXISTS review_period_secs INTEGER,
  ADD COLUMN IF NOT EXISTS dispute_timeout_secs INTEGER;

ALTER TABLE contracts
  ALTER COLUMN review_period_secs SET DEFAULT 604800,
  ALTER COLUMN dispute_timeout_secs SET DEFAULT 604800;
UPDATE contracts
SET review_period_secs = COALESCE(review_period_secs, 604800),
    dispute_timeout_secs = COALESCE(dispute_timeout_secs, 604800);
ALTER TABLE contracts
  ALTER COLUMN review_period_secs SET NOT NULL,
  ALTER COLUMN dispute_timeout_secs SET NOT NULL;
ALTER TABLE contracts DROP CONSTRAINT IF EXISTS contracts_review_period_check;
ALTER TABLE contracts DROP CONSTRAINT IF EXISTS contracts_dispute_timeout_check;
ALTER TABLE contracts
  ADD CONSTRAINT contracts_review_period_check
    CHECK (review_period_secs BETWEEN 60 AND 7776000),
  ADD CONSTRAINT contracts_dispute_timeout_check
    CHECK (dispute_timeout_secs BETWEEN 60 AND 7776000);
ALTER TABLE contracts DROP CONSTRAINT IF EXISTS contracts_terms_hash_check;
ALTER TABLE contracts
  ADD CONSTRAINT contracts_terms_hash_check
    CHECK (terms_hash IS NULL OR terms_hash ~ '^sha256:[a-f0-9]{64}$');

ALTER TABLE acceptances
  ADD COLUMN IF NOT EXISTS terms_hash TEXT,
  ADD COLUMN IF NOT EXISTS signature TEXT;
ALTER TABLE acceptances
  DROP CONSTRAINT IF EXISTS acceptances_pkey,
  ADD PRIMARY KEY (contract_id, party_wallet, accepted_version);

ALTER TABLE disputes
  ADD COLUMN IF NOT EXISTS decision_rationale TEXT,
  ADD COLUMN IF NOT EXISTS frozen_on_chain BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE disputes DROP CONSTRAINT IF EXISTS disputes_decision_check;
ALTER TABLE disputes
  ADD CONSTRAINT disputes_decision_check
    CHECK (decision IS NULL OR decision IN ('release', 'refund', 'partial'));

ALTER TABLE transaction_confirmations
  DROP CONSTRAINT IF EXISTS transaction_confirmations_operation_check;
ALTER TABLE transaction_confirmations
  ADD CONSTRAINT transaction_confirmations_operation_check
  CHECK (operation IN (
    'deposit', 'deliver', 'confirm_receipt', 'open_dispute',
    'decide', 'release', 'refund', 'claim', 'cancel', 'close_escrow'
  ));

CREATE TABLE IF NOT EXISTS idempotency_keys (
  wallet TEXT NOT NULL,
  key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status INTEGER NOT NULL CHECK (response_status BETWEEN 200 AND 599),
  response_body JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (wallet, key)
);
CREATE INDEX IF NOT EXISTS idempotency_created_idx
  ON idempotency_keys (created_at);

CREATE TABLE IF NOT EXISTS dispute_allocations (
  dispute_id UUID PRIMARY KEY REFERENCES disputes(id) ON DELETE CASCADE,
  buyer_amount_minor NUMERIC(20, 0) NOT NULL
    CHECK (buyer_amount_minor >= 0),
  seller_amount_minor NUMERIC(20, 0) NOT NULL
    CHECK (seller_amount_minor >= 0),
  buyer_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  seller_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  buyer_claimed_signature TEXT,
  seller_claimed_signature TEXT,
  buyer_claimed_at TIMESTAMPTZ,
  seller_claimed_at TIMESTAMPTZ,
  CHECK (
    (buyer_claimed_signature IS NULL) = (buyer_claimed_at IS NULL)
    AND (seller_claimed_signature IS NULL) = (seller_claimed_at IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS dispute_claims (
  dispute_id UUID NOT NULL REFERENCES disputes(id) ON DELETE CASCADE,
  claimant_wallet TEXT NOT NULL,
  allocation_minor NUMERIC(20, 0) NOT NULL CHECK (allocation_minor > 0),
  claimed_minor NUMERIC(20, 0) NOT NULL CHECK (claimed_minor >= 0),
  signature TEXT NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (dispute_id, claimant_wallet),
  UNIQUE (signature)
);

CREATE OR REPLACE FUNCTION validate_dispute_allocations()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  distributable NUMERIC(20, 0);
BEGIN
  SELECT c.amount_minor
  INTO distributable
  FROM disputes d
  JOIN contracts c ON c.id = d.contract_id
  WHERE d.id = NEW.dispute_id;

  IF distributable IS NULL THEN
    RAISE EXCEPTION 'Litige ou contrat introuvable';
  END IF;
  IF NEW.buyer_amount_minor + NEW.seller_amount_minor <> distributable THEN
    RAISE EXCEPTION 'Les allocations doivent égaler exactement le montant distribuable';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS dispute_allocations_sum_check ON dispute_allocations;
CREATE TRIGGER dispute_allocations_sum_check
  BEFORE INSERT OR UPDATE ON dispute_allocations
  FOR EACH ROW EXECUTE FUNCTION validate_dispute_allocations();

CREATE OR REPLACE FUNCTION contract_event_audit_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'contract_events est en ajout seul';
END;
$$;
DROP TRIGGER IF EXISTS contract_events_no_update ON contract_events;
CREATE TRIGGER contract_events_no_update
  BEFORE UPDATE OR DELETE ON contract_events
  FOR EACH ROW EXECUTE FUNCTION contract_event_audit_immutable();
