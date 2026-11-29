import { createContext, useContext } from "react";

export interface WalletState {
  status: "disconnected" | "connecting" | "connected";
  address: string | null;
  sessionToken: string | null;
  sessionExpiresAt: string | null;
  error: string | null;
}

export interface WalletCtx extends WalletState {
  phantomAvailable: boolean;
  connectPhantom: () => Promise<void>;
  authenticate: () => Promise<void>;
  signMessage: (message: string) => Promise<string>;
  disconnect: () => Promise<void>;
}

export const WalletContext = createContext<WalletCtx | null>(null);

export function useWallet() {
  const value = useContext(WalletContext);
  if (!value) throw new Error("useWallet must be used inside WalletProvider");
  return value;
}
