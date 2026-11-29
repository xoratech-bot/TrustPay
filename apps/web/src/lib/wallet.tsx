import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { createAuthChallenge, revokeSession, verifyAuthChallenge } from "./trustpay/api";
import { t } from "@/lib/i18n";

interface WalletState {
  status: "disconnected" | "connecting" | "connected";
  address: string | null;
  sessionToken: string | null;
  sessionExpiresAt: string | null;
  error: string | null;
}

interface WalletCtx extends WalletState {
  phantomAvailable: boolean;
  connectPhantom: () => Promise<void>;
  authenticate: () => Promise<void>;
  signMessage: (message: string) => Promise<string>;
  disconnect: () => Promise<void>;
}

interface PhantomProvider {
  isPhantom?: boolean;
  connect: () => Promise<{ publicKey: { toString(): string } }>;
  disconnect: () => Promise<void>;
  signMessage?: (message: Uint8Array, display: "utf8") => Promise<{ signature: Uint8Array }>;
  on?: (
    event: "accountChanged",
    handler: (publicKey: { toString(): string } | null) => void,
  ) => void;
  removeListener?: (
    event: "accountChanged",
    handler: (publicKey: { toString(): string } | null) => void,
  ) => void;
}

function getPhantom(): PhantomProvider | null {
  const w = window as unknown as { phantom?: { solana?: PhantomProvider } };
  return w.phantom?.solana?.isPhantom ? w.phantom.solana : null;
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

const Ctx = createContext<WalletCtx | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WalletState>({
    status: "disconnected",
    address: null,
    sessionToken: null,
    sessionExpiresAt: null,
    error: null,
  });
  const [phantomAvailable, setPhantomAvailable] = useState(false);

  useEffect(() => {
    setPhantomAvailable(!!getPhantom());
    const phantom = getPhantom();
    const handleAccountChanged = (publicKey: { toString(): string } | null) => {
      setState((current) => ({
        ...current,
        status: publicKey ? "connected" : "disconnected",
        address: publicKey?.toString() ?? null,
        sessionToken: null,
        sessionExpiresAt: null,
        error: publicKey
          ? t(
              "Wallet account changed. Sign in again to continue.",
              "Le compte wallet a changé. Reconnectez-vous pour continuer.",
            )
          : null,
      }));
    };
    phantom?.on?.("accountChanged", handleAccountChanged);
    return () => phantom?.removeListener?.("accountChanged", handleAccountChanged);
  }, []);

  const connectPhantom = useCallback(async () => {
    const phantom = getPhantom();
    if (!phantom) {
      setState((current) => ({
        ...current,
        error: t(
          "Phantom was not detected in this browser.",
          "Phantom n'est pas détecté dans ce navigateur.",
        ),
      }));
      return;
    }

    setState({
      status: "connecting",
      address: null,
      sessionToken: null,
      sessionExpiresAt: null,
      error: null,
    });
    try {
      const result = await phantom.connect();
      setState({
        status: "connected",
        address: result.publicKey.toString(),
        sessionToken: null,
        sessionExpiresAt: null,
        error: null,
      });
    } catch (error) {
      setState({
        status: "disconnected",
        address: null,
        sessionToken: null,
        sessionExpiresAt: null,
        error:
          error instanceof Error
            ? error.message
            : t("Wallet connection was rejected.", "La connexion au wallet a été refusée."),
      });
    }
  }, []);

  const signMessage = useCallback(
    async (message: string) => {
      const phantom = getPhantom();
      if (!state.address || !phantom?.signMessage) {
        throw new Error(
          t(
            "This wallet cannot sign messages. Install or unlock Phantom and try again.",
            "Ce wallet ne peut pas signer de message. Installez ou déverrouillez Phantom, puis réessayez.",
          ),
        );
      }
      const result = await phantom.signMessage(new TextEncoder().encode(message), "utf8");
      return encodeBase64(result.signature);
    },
    [state.address],
  );

  const authenticate = useCallback(async () => {
    if (!state.address) {
      throw new Error(
        t("Connect a wallet before signing in.", "Connectez un wallet avant de vous authentifier."),
      );
    }
    setState((current) => ({ ...current, error: null }));
    try {
      const challenge = await createAuthChallenge(state.address);
      const signature = await signMessage(challenge.message);
      const session = await verifyAuthChallenge({
        walletAddress: state.address,
        nonce: challenge.nonce,
        signature,
      });
      setState((current) => {
        if (current.address !== state.address) return current;
        return {
          ...current,
          sessionToken: session.accessToken,
          sessionExpiresAt: session.expiresAt,
          error: null,
        };
      });
    } catch (error) {
      setState((current) => ({
        ...current,
        error:
          error instanceof Error
            ? error.message
            : t("Wallet authentication failed.", "L'authentification du wallet a échoué."),
      }));
      throw error;
    }
  }, [signMessage, state.address]);

  const disconnect = useCallback(async () => {
    let logoutError: unknown;
    if (state.sessionToken) {
      try {
        await revokeSession(state.sessionToken);
      } catch (error) {
        logoutError = error;
      }
    }
    try {
      await getPhantom()?.disconnect();
    } catch (error) {
      logoutError ??= error;
    } finally {
      setState({
        status: "disconnected",
        address: null,
        sessionToken: null,
        sessionExpiresAt: null,
        error: null,
      });
    }
    if (logoutError) throw logoutError;
  }, [state.sessionToken]);

  return (
    <Ctx.Provider
      value={{ ...state, phantomAvailable, connectPhantom, authenticate, signMessage, disconnect }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useWallet() {
  const value = useContext(Ctx);
  if (!value) throw new Error("useWallet must be used inside WalletProvider");
  return value;
}
