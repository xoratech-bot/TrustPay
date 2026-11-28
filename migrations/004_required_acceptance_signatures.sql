ALTER TABLE acceptances
  ADD CONSTRAINT acceptances_signature_required
  CHECK (signature IS NOT NULL AND signature <> '') NOT VALID;
