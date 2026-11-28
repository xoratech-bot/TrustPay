ALTER TABLE contracts DROP CONSTRAINT IF EXISTS contracts_status_check;
ALTER TABLE contracts
  ADD CONSTRAINT contracts_status_check CHECK (status IN (
    'DRAFT', 'PENDING_ACCEPTANCE', 'ACCEPTED', 'FUNDED', 'IN_PROGRESS',
    'DELIVERED', 'CONFIRMED', 'DISPUTED', 'AWAITING_CLAIMS',
    'PARTIALLY_SETTLED', 'SETTLED', 'RELEASED', 'REFUNDED', 'EXPIRED',
    'CANCELLED'
  ));

ALTER TABLE transaction_confirmations
  DROP CONSTRAINT IF EXISTS transaction_confirmations_operation_check;
ALTER TABLE transaction_confirmations
  ADD CONSTRAINT transaction_confirmations_operation_check CHECK (operation IN (
    'initialize', 'deposit', 'deliver', 'confirm_receipt', 'open_dispute',
    'decide', 'expire', 'release', 'claim', 'cancel', 'close_escrow', 'refund'
  ));

ALTER TABLE disputes DROP CONSTRAINT IF EXISTS disputes_status_check;
ALTER TABLE disputes
  ADD CONSTRAINT disputes_status_check CHECK (status IN ('OPEN', 'DECIDED', 'EXPIRED'));

CREATE TABLE contract_allocations (
  contract_id UUID PRIMARY KEY REFERENCES contracts(id),
  dispute_id UUID UNIQUE REFERENCES disputes(id),
  source TEXT NOT NULL CHECK (source IN (
    'arbitrator', 'expired_unconfirmed', 'expired_arbitrator'
  )),
  buyer_amount_minor NUMERIC(20, 0) NOT NULL CHECK (buyer_amount_minor >= 0),
  seller_amount_minor NUMERIC(20, 0) NOT NULL CHECK (seller_amount_minor >= 0),
  decision_signature TEXT UNIQUE,
  confirmed_on_chain_at TIMESTAMPTZ,
  buyer_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  seller_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  buyer_claimed_signature TEXT UNIQUE,
  seller_claimed_signature TEXT UNIQUE,
  buyer_claimed_at TIMESTAMPTZ,
  seller_claimed_at TIMESTAMPTZ,
  CHECK ((source IN ('arbitrator', 'expired_arbitrator')) = (dispute_id IS NOT NULL)),
  CHECK ((decision_signature IS NULL) = (confirmed_on_chain_at IS NULL)),
  CHECK ((buyer_claimed_signature IS NULL) = (buyer_claimed_at IS NULL)),
  CHECK ((seller_claimed_signature IS NULL) = (seller_claimed_at IS NULL)),
  CHECK (buyer_claimed = (buyer_claimed_signature IS NOT NULL)),
  CHECK (seller_claimed = (seller_claimed_signature IS NOT NULL))
);

CREATE OR REPLACE FUNCTION validate_contract_allocations()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  distributable NUMERIC(20, 0);
  recorded_decision TEXT;
BEGIN
  SELECT amount_minor INTO distributable
  FROM contracts WHERE id = NEW.contract_id;
  IF distributable IS NULL THEN
    RAISE EXCEPTION 'Contrat introuvable';
  END IF;
  IF NEW.buyer_amount_minor + NEW.seller_amount_minor <> distributable THEN
    RAISE EXCEPTION 'Les allocations doivent égaler exactement le montant du contrat';
  END IF;
  IF NEW.source IN ('arbitrator', 'expired_arbitrator') THEN
    SELECT decision INTO recorded_decision
    FROM disputes
    WHERE id = NEW.dispute_id AND contract_id = NEW.contract_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Le litige ne correspond pas au contrat';
    END IF;
    IF NEW.source = 'arbitrator'
      AND ((recorded_decision = 'release'
            AND (NEW.buyer_amount_minor <> 0 OR NEW.seller_amount_minor <> distributable))
        OR (recorded_decision = 'refund'
            AND (NEW.buyer_amount_minor <> distributable OR NEW.seller_amount_minor <> 0))
        OR (recorded_decision = 'partial'
            AND (NEW.buyer_amount_minor = 0 OR NEW.seller_amount_minor = 0))
        OR recorded_decision IS NULL) THEN
      RAISE EXCEPTION 'Les allocations ne correspondent pas à la décision enregistrée';
    END IF;
  ELSIF NEW.source IN ('expired_unconfirmed', 'expired_arbitrator')
    AND (NEW.buyer_amount_minor <> distributable OR NEW.seller_amount_minor <> 0) THEN
    RAISE EXCEPTION 'Une expiration sans litige rembourse intégralement l''acheteur';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER contract_allocations_sum_check
  BEFORE INSERT OR UPDATE ON contract_allocations
  FOR EACH ROW EXECUTE FUNCTION validate_contract_allocations();
