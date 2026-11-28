import "dotenv/config";
import { Connection, PublicKey } from "@solana/web3.js";
import pino from "pino";
import { WalletAuthService } from "./auth.js";
import { createApp } from "./app.js";
import { createDatabase } from "./database.js";
import { PostgresRepository } from "./repository.js";
import {
  DevnetSignatureVerifier,
  OFFICIAL_DEVNET_ESCROW_PROGRAM_ID
} from "./solana.js";

async function start() {
  const port = Number(process.env.PORT ?? 3001);
  const host = process.env.HOST ?? "127.0.0.1";
  const rpcUrl = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
  const configuredEscrowProgramId =
    process.env.SOLANA_ESCROW_PROGRAM_ID?.trim()
    || OFFICIAL_DEVNET_ESCROW_PROGRAM_ID;
  if (configuredEscrowProgramId !== OFFICIAL_DEVNET_ESCROW_PROGRAM_ID) {
    throw new Error("SOLANA_ESCROW_PROGRAM_ID must match the official deployed TrustPay program.");
  }
  const escrowProgramId = OFFICIAL_DEVNET_ESCROW_PROGRAM_ID;
  const arbiterWallet = process.env.SOLANA_ARBITER_WALLET;
  if (escrowProgramId) new PublicKey(escrowProgramId);
  if (arbiterWallet) new PublicKey(arbiterWallet);
  const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
  const pool = createDatabase();
  const repository = new PostgresRepository(pool);
  await repository.ping();
  const auth = new WalletAuthService(
    repository,
    process.env.AUTH_DOMAIN ?? `${host}:${port}`
  );
  const connection = new Connection(rpcUrl, "confirmed");
  const verifier = new DevnetSignatureVerifier(connection);
  const origins = (process.env.CORS_ORIGINS
    ?? "http://localhost:3000,http://127.0.0.1:3000")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean);

  const app = createApp({
    repository,
    auth,
    verifier,
    escrowProgramId,
    arbiterWallet,
    allowedOrigins: origins,
    logger
  });
  const server = app.listen(port, host, () => {
    logger.info({ host, port, network: "devnet" }, "TrustPay API started");
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, "TrustPay API shutting down");
    server.close(async error => {
      if (error) logger.error({ errorName: error.name }, "HTTP server close failed");
      await repository.close();
      process.exitCode = error ? 1 : 0;
    });
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

start().catch(error => {
  const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
  logger.fatal({
    errorName: error instanceof Error ? error.name : "UnknownError",
    errorMessage: error instanceof Error ? error.message.slice(0, 300) : "Erreur inconnue."
  }, "TrustPay API failed to start");
  process.exitCode = 1;
});
