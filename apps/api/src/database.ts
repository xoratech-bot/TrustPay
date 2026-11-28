import { Pool } from "pg";

export function createDatabase(databaseUrl = process.env.DATABASE_URL): Pool {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL est requis pour démarrer l'API TrustPay.");
  }
  return new Pool({
    connectionString: databaseUrl,
    max: Number(process.env.DB_POOL_MAX ?? 10),
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 10_000,
    application_name: "trustpay-api",
    ssl: process.env.DATABASE_SSL === "true"
      ? { rejectUnauthorized: true }
      : undefined
  });
}
