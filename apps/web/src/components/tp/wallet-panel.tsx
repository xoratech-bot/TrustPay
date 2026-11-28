import { Check, Copy, ExternalLink, FlaskConical, LogOut, ShieldCheck, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useWallet } from "@/lib/wallet";
import { shortAddress } from "@/lib/trustpay/format";
import { Card, DemoTag, NetworkBadge } from "./bits";
import { t } from "@/lib/i18n";

/** Wallet connection state: connected, short public address, network, disconnect. */
export function WalletPanel() {
  const w = useWallet();
  if (w.status === "connected" && w.address) {
    return (
      <Card glass className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-success-text"><Check className="size-4" aria-hidden="true" /> {t("Wallet connected", "Wallet connecté")}</p>
          {w.kind === "demo" ? <DemoTag label={t("Demo wallet", "Wallet démo")} /> : <NetworkBadge />}
        </div>
        <div className="mt-4 flex items-center gap-3">
          <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-gradient-primary text-primary-foreground" aria-hidden="true"><Wallet className="size-6" /></span>
          <div className="min-w-0">
            <p className="font-mono text-lg font-semibold">{shortAddress(w.address, 6, 6)}</p>
            <p className="text-xs text-muted-foreground">{w.kind === "phantom" ? t("Phantom · expected network: Solana Devnet", "Phantom · réseau attendu : Solana Devnet") : t("Fictional demo address · Solana Devnet", "Adresse fictive de démonstration · Solana Devnet")}</p>
          </div>
        </div>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" onClick={() => void navigator.clipboard?.writeText(w.address!).then(() => toast.success(t("Address copied.", "Adresse copiée.")))}>
            <Copy /> {t("Copy address", "Copier l'adresse")}
          </Button>
          {w.kind === "phantom" ? (
            <a className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card px-5 text-sm font-semibold hover:bg-muted" href={`https://explorer.solana.com/address/${w.address}?cluster=devnet`} target="_blank" rel="noreferrer">
              <ExternalLink className="size-4" /> {t("Devnet explorer", "Explorer Devnet")}
            </a>
          ) : null}
          <Button variant="ghost" onClick={w.disconnect}><LogOut /> {t("Disconnect", "Déconnecter")}</Button>
        </div>
      </Card>
    );
  }
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-lg font-bold">{t("Connect a wallet", "Connecter un wallet")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("Your wallet signs transactions. TrustPay never collects or stores your private keys or seed phrase.", "Votre wallet signe les transactions. TrustPay ne collecte ni ne stocke jamais vos clés privées ou votre phrase secrète.")}</p>
      <div className="mt-5 flex flex-col gap-3">
        <Button size="lg" onClick={() => void w.connectPhantom()} disabled={w.status === "connecting"}>
          <Wallet /> {w.status === "connecting" ? t("Connecting…", "Connexion…") : w.phantomAvailable ? t("Connect Phantom", "Connecter Phantom") : t("Connect Phantom (not detected)", "Connecter Phantom (non détecté)")}
        </Button>
        <Button size="lg" variant="outline" onClick={w.connectDemo}>
          <FlaskConical /> {t("Continue with the demo wallet", "Continuer avec le wallet de démonstration")}
        </Button>
      </div>
      {w.error ? <p className="mt-3 text-sm text-danger-text" role="alert">{w.error}</p> : null}
      <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {t("Use a test wallet configured for Solana Devnet. No real funds are needed.", "Utilisez un wallet de test configuré sur Solana Devnet. Aucun vrai fonds n'est nécessaire.")}
      </p>
    </Card>
  );
}
