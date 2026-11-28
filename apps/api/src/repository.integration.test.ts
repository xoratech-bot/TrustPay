import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { PostgresRepository } from "./repository.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration("PostgresRepository integration", () => {
  const schema = `trustpay_test_${randomUUID().replaceAll("-", "")}`;
  let admin: Pool;
  let pool: Pool;
  let repository: PostgresRepository;

  const buyer = "11111111111111111111111111111111";
  const seller = "So11111111111111111111111111111111111111112";
  const input = {
    title: "Integration test",
    description: "Persistent contract integration test.",
    amountMinor: "1000",
    tokenMint: buyer,
    dueAt: "2027-01-01T00:00:00.000Z",
    acceptanceCriteria: "The contract is accepted and confirmed.",
    termsHash: `sha256:${"a".repeat(64)}`,
    buyerWallet: buyer,
    sellerWallet: seller
  };

  async function createContract() {
    return repository.createContract(
      input,
      seller,
      randomUUID(),
      randomUUID().replaceAll("-", "").padEnd(64, "0").slice(0, 64)
    );
  }

  beforeAll(async () => {
    if (!databaseUrl) return;
    admin = new Pool({ connectionString: databaseUrl });
    await admin.query(`CREATE SCHEMA "${schema}"`);
    pool = new Pool({
      connectionString: databaseUrl,
      options: `-c search_path=${schema}`
    });
    await pool.query(`
      CREATE TABLE schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    for (const file of [
      "001_initial.sql",
      "002_backend_consolidation.sql",
      "003_onchain_workflow.sql",
      "004_required_acceptance_signatures.sql"
    ]) {
      const migration = await readFile(
        resolve(process.cwd(), "../../migrations", file),
        "utf8"
      );
      await pool.query(migration);
    }
    repository = new PostgresRepository(pool);
  });

  afterAll(async () => {
    if (!databaseUrl) return;
    await pool?.end();
    if (admin) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.end();
    }
  });

  it("creates contracts concurrently and records both party acceptances", async () => {
    const [first, second] = await Promise.all([createContract(), createContract()]);
    expect(first.id).not.toBe(second.id);
    const firstTermsHash = (first as typeof first & { termsHash: string }).termsHash;

    await expect(repository.acceptContract(first.id, buyer, 1, firstTermsHash, "buyer-signature"))
      .resolves.toMatchObject({ status: "PENDING_ACCEPTANCE" });
    await expect(repository.acceptContract(first.id, seller, 1, firstTermsHash, "seller-signature"))
      .resolves.toMatchObject({ status: "ACCEPTED" });
    await expect(repository.acceptContract(
      second.id,
      "11111111111111111111111111111112",
      1,
      (second as typeof second & { termsHash: string }).termsHash,
      "unauthorized-signature"
    ))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(repository.getContract(second.id))
      .resolves.toMatchObject({ status: "DRAFT" });
    const { rows } = await pool.query(
      "SELECT party_wallet, signature FROM acceptances WHERE contract_id = $1 ORDER BY party_wallet",
      [first.id]
    );
    expect(rows).toEqual([
      { party_wallet: buyer, signature: "buyer-signature" },
      { party_wallet: seller, signature: "seller-signature" }
    ]);
    await expect(pool.query(
      `INSERT INTO acceptances (
         contract_id, party_wallet, accepted_version, terms_hash, signature
       ) VALUES ($1, $2, 1, $3, NULL)`,
      [second.id, buyer, (second as typeof second & { termsHash: string }).termsHash]
    )).rejects.toThrow();
  });

  it("serializes concurrent duplicate confirmations and rejects signature reuse", async () => {
    const contract = await createContract();
    const termsHash = (contract as typeof contract & { termsHash: string }).termsHash;
    await repository.acceptContract(contract.id, buyer, 1, termsHash, "buyer-signature");
    await repository.acceptContract(contract.id, seller, 1, termsHash, "seller-signature");
    const signature = `sig-${randomUUID()}`;
    const confirmation = { signature, operation: "deposit" as const };

    const results = await Promise.all([
      repository.confirmTransaction(contract.id, buyer, confirmation),
      repository.confirmTransaction(contract.id, buyer, confirmation)
    ]);
    expect(results.map(result => result.status)).toEqual(["FUNDED", "FUNDED"]);
    await expect(repository.getTransactionConfirmation(signature))
      .resolves.toEqual({ contractId: contract.id, operation: "deposit" });
    await expect(repository.confirmTransaction(
      contract.id,
      buyer,
      { signature, operation: "cancel" }
    )).rejects.toMatchObject({ code: "CONFLICT" });

    const other = await createContract();
    await expect(repository.confirmTransaction(other.id, buyer, confirmation))
      .rejects.toMatchObject({ code: "CONFLICT" });
    const { rows } = await pool.query(
      "SELECT COUNT(*)::int AS count FROM transaction_confirmations WHERE signature = $1",
      [signature]
    );
    expect(rows[0].count).toBe(1);
  });

  it("rolls back earlier writes when an error occurs inside the transaction", async () => {
    const rollbackWallet = "11111111111111111111111111111113";
    await pool.query(`
      CREATE FUNCTION reject_contract_event() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'injected event failure';
      END;
      $$
    `);
    await pool.query(`
      CREATE TRIGGER reject_contract_event
      BEFORE INSERT ON contract_events
      FOR EACH ROW EXECUTE FUNCTION reject_contract_event()
    `);
    const id = randomUUID();

    try {
      await expect(repository.createContract(
        input,
        rollbackWallet,
        id,
        randomUUID().replaceAll("-", "").padEnd(64, "0").slice(0, 64)
      )).rejects.toThrow("injected event failure");
    } finally {
      await pool.query("DROP TRIGGER reject_contract_event ON contract_events");
      await pool.query("DROP FUNCTION reject_contract_event()");
    }

    const { rows } = await pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM users WHERE wallet_address = $1) AS users,
         (SELECT COUNT(*)::int FROM contracts WHERE id = $2) AS contracts`,
      [rollbackWallet, id]
    );
    expect(rows[0]).toEqual({ users: 0, contracts: 0 });
  });

  it("preserves database constraints and transaction rollback on duplicate contract IDs", async () => {
    const id = randomUUID();
    const chainId = "ab".repeat(32);
    await repository.createContract(input, seller, id, chainId);

    const newWallet = "11111111111111111111111111111114";
    await expect(repository.createContract(
      { ...input, buyerWallet: newWallet },
      newWallet,
      id,
      "cd".repeat(32)
    ))
      .rejects.toThrow();
    const { rows } = await pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM contracts WHERE id = $1) AS contracts,
         (SELECT COUNT(*)::int FROM users WHERE wallet_address = $2) AS users`,
      [id, newWallet]
    );
    expect(rows[0]).toEqual({ contracts: 1, users: 0 });
  });

  it("enforces foreign keys and amount constraints", async () => {
    await expect(pool.query(
      `INSERT INTO contract_events (id, contract_id, actor_wallet, action)
       VALUES ($1, $2, $3, 'INVALID_PARENT')`,
      [randomUUID(), randomUUID(), buyer]
    )).rejects.toThrow();
    await expect(pool.query(
      `INSERT INTO transaction_confirmations (
         contract_id, signature, operation, actor_wallet, on_chain_confirmed_at
       ) VALUES ($1, $2, 'deposit', $3, NOW())`,
      [randomUUID(), `sig-${randomUUID()}`, buyer]
    )).rejects.toThrow();

    await expect(repository.createContract(
      { ...input, amountMinor: "18446744073709551616" },
      seller,
      randomUUID(),
      randomUUID().replaceAll("-", "").padEnd(64, "0").slice(0, 64)
    )).rejects.toThrow();
  });

  it("supports partial allocations and records idempotency atomically", async () => {
    const contract = await createContract();
    const disputeId = randomUUID();
    await pool.query(
      `INSERT INTO disputes (
         id, contract_id, opened_by, reason, status
       ) VALUES ($1, $2, $3, 'Test allocation sums.', 'OPEN')`,
      [disputeId, contract.id, buyer]
    );
    await expect(pool.query(
      `INSERT INTO dispute_allocations (
         dispute_id, buyer_amount_minor, seller_amount_minor
       ) VALUES ($1, 400, 599)`,
      [disputeId]
    )).rejects.toThrow();

    await pool.query(
      `INSERT INTO dispute_allocations (
         dispute_id, buyer_amount_minor, seller_amount_minor
       ) VALUES ($1, 400, 600)`,
      [disputeId]
    );
    await repository.saveIdempotent(
      buyer,
      "integration-idempotency",
      { requestHash: "hash-a", status: 201, body: { ok: true } }
    );
    await expect(repository.getIdempotent(buyer, "integration-idempotency"))
      .resolves.toEqual({ requestHash: "hash-a", status: 201, body: { ok: true } });
  });

  it("upgrades a database created by the immutable historical 001 migration", async () => {
    const legacySchema = `trustpay_legacy_${randomUUID().replaceAll("-", "")}`;
    const legacyPool = new Pool({
      connectionString: databaseUrl,
      options: `-c search_path=${legacySchema}`
    });
    await admin.query(`CREATE SCHEMA "${legacySchema}"`);

    try {
      const initial = await readFile(
        resolve(process.cwd(), "../../migrations/001_initial.sql"),
        "utf8"
      );
      await legacyPool.query(initial);
      const creatorId = randomUUID();
      const contractId = randomUUID();
      await legacyPool.query(
        `INSERT INTO users (id, display_name, wallet_address)
         VALUES ($1, 'Historical user', $2)`,
        [creatorId, seller]
      );
      await legacyPool.query(
        `INSERT INTO contracts (
           id, creator_id, buyer_wallet, seller_wallet, title, description,
           amount_minor, token_mint, due_at, acceptance_criteria, status
         ) VALUES (
           $1, $2, $3, $4, 'Historical contract',
           'A contract created with migration 001.', '1000', $5,
           '2027-01-01T00:00:00Z', 'Completion must be verified.', 'DRAFT'
         )`,
        [contractId, creatorId, buyer, seller, buyer]
      );

      for (const file of [
        "002_backend_consolidation.sql",
        "003_onchain_workflow.sql",
        "004_required_acceptance_signatures.sql"
      ]) {
        const migration = await readFile(
          resolve(process.cwd(), "../../migrations", file),
          "utf8"
        );
        await legacyPool.query(migration);
      }

      const { rows } = await legacyPool.query(
        `SELECT c.creator_wallet, c.chain_contract_id, c.amount_minor::text AS amount_minor,
                pg_typeof(c.amount_minor)::text AS amount_type
         FROM contracts c WHERE c.id = $1`,
        [contractId]
      );
      expect(rows[0]).toEqual({
        creator_wallet: seller,
        chain_contract_id: createHash("sha256").update(contractId, "utf8").digest("hex"),
        amount_minor: "1000",
        amount_type: "numeric"
      });
    } finally {
      await legacyPool.end();
      await admin.query(`DROP SCHEMA IF EXISTS "${legacySchema}" CASCADE`);
    }
  });
});
