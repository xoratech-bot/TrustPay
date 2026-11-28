import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { ME } from "./trustpay/mock-data";
import { t } from "@/lib/i18n";

/**
 * Wallet connection. Phantom is used when installed (real public key, Devnet expected);
 * otherwise the user may continue with the clearly labeled demo wallet.
 * The app never asks for, reads or stores a private key or seed phrase.
 */
type WalletKind = "phantom" | "demo";
interface WalletState {
  status: "disconnected" | "connecting" | "connected";
  address: string | null;
  kind: WalletKind | null;
  error: string | null;
}
interface WalletCtx extends WalletState {
  phantomAvailable: boolean;
  connectPhantom: () => Promise<void>;
  connectDemo: () => void;
  disconnect: () => void;
}

interface PhantomProvider {
  isPhantom?: boolean;
  connect: () => Promise<{ publicKey: { toString(): string } }>;
  disconnect: () => Promise<void>;
}
function getPhantom(): PhantomProvider | null {
  const w = window as unknown as { phantom?: { solana?: PhantomProvider } };
  return w.phantom?.solana?.isPhantom ? w.phantom.solana : null;
}

const KEY = "trustpay-wallet";
const Ctx = createContext<WalletCtx | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WalletState>({ status: "disconnected", address: null, kind: null, error: null });
  const [phantomAvailable, setPhantomAvailable] = useState(false);

  useEffect(() => {
    setPhantomAvailable(!!getPhantom());
    const saved = localStorage.getItem(KEY);
    if (saved === "demo") setState({ status: "connected", address: ME.walletAddress, kind: "demo", error: null });
  }, []);

  const connectPhantom = useCallback(async () => {
    const p = getPhantom();
    if (!p) {
      setState((s) => ({ ...s, error: t("Phantom was not detected in this browser.", "Phantom n'est pas détecté dans ce navigateur.") }));
      return;
    }
    setState((s) => ({ ...s, status: "connecting", error: null }));
    try {
      const res = await p.connect();
      setState({ status: "connected", address: res.publicKey.toString(), kind: "phantom", error: null });
      localStorage.removeItem(KEY);
    } catch {
      setState({ status: "disconnected", address: null, kind: null, error: t("Connection was rejected in the wallet.", "Connexion refusée dans le wallet.") });
    }
  }, []);

  const connectDemo = useCallback(() => {
    localStorage.setItem(KEY, "demo");
    setState({ status: "connected", address: ME.walletAddress, kind: "demo", error: null });
  }, []);

  const disconnect = useCallback(() => {
    localStorage.removeItem(KEY);
    void getPhantom()?.disconnect().catch(() => undefined);
    setState({ status: "disconnected", address: null, kind: null, error: null });
  }, []);

  return (
    <Ctx.Provider value={{ ...state, phantomAvailable, connectPhantom, connectDemo, disconnect }}>{children}</Ctx.Provider>
  );
}

export function useWallet() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWallet must be used inside WalletProvider");
  return v;
}
