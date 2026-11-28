import "dotenv/config";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createDatabase } from "./database.js";

async function migrate() {
  const pool = createDatabase();
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(792641055)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        checksum TEXT,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(
      "ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum TEXT"
    );
    const directory = resolve(process.cwd(), "../../migrations");
    const files = (await readdir(directory))
      .filter(file => /^\d+_[a-z0-9_]+\.sql$/.test(file))
      .sort();
    for (const file of files) {
      const applied = await client.query(
        "SELECT checksum FROM schema_migrations WHERE version = $1",
        [file]
      );
      const sql = await readFile(resolve(directory, file), "utf8");
      const checksum = createHash("sha256").update(sql, "utf8").digest("hex");
      if (applied.rowCount) {
        const recorded = applied.rows[0]?.checksum as string | null;
        if (recorded && recorded !== checksum) {
          throw new Error(
            `Migration déjà appliquée avec un contenu différent: ${file}`
          );
        }
        continue;
      }
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)",
          [file, checksum]
        );
        await client.query("COMMIT");
        console.info(`Migration appliquée: ${file}`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock(792641055)");
    client.release();
    await pool.end();
  }
}

migrate().catch(error => {
  console.error("Échec des migrations PostgreSQL.", error);
  process.exitCode = 1;
});
