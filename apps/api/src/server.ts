import "dotenv/config";
import { Connection } from "@solana/web3.js";
import pino from "pino";
import { createApp } from "./app.js";
import { DevnetSignatureVerifier } from "./solana.js";

const port = Number(process.env.PORT ?? 3001);
const rpcUrl = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
const connection = new Connection(rpcUrl, "confirmed");
const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });

const app = createApp({
  verifier: new DevnetSignatureVerifier(connection),
  escrowProgramId: process.env.SOLANA_ESCROW_PROGRAM_ID,
  arbiterWallet: process.env.SOLANA_ARBITER_WALLET
});

app.listen(port, "127.0.0.1", () => {
  logger.info({ port, rpcUrl, network: "devnet" }, "TrustPay API started");
});
