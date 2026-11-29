import { createFileRoute } from "@tanstack/react-router";
import { Info } from "lucide-react";
import { PageHeader } from "@/components/tp/app-shell";
import { Card } from "@/components/tp/bits";
import { WalletPanel } from "@/components/tp/wallet-panel";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/_app/wallet")({
  head: () => ({
    meta: [
      { title: "Wallet — TrustPay" },
      {
        name: "description",
        content: "Solana Devnet wallet connection, public address and network.",
      },
      { property: "og:title", content: "Wallet — TrustPay" },
      {
        property: "og:description",
        content: "Solana Devnet wallet connection, public address and network.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: WalletPage,
});

function WalletPage() {
  return (
    <div className="animate-rise mx-auto max-w-2xl">
      <PageHeader eyebrow={t("Account", "Compte")} title="Wallet" />
      <WalletPanel />
      <Card className="mt-4 flex gap-3 p-5 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <p>
          {t(
            "The wallet balance is not shown until on-chain reads are connected. TrustPay will then separate your available balance from funds committed to escrows.",
            "Le solde du wallet n'est pas affiché tant que la lecture on-chain n'est pas reliée. TrustPay distinguera alors votre solde disponible des fonds engagés dans les escrows.",
          )}
        </p>
      </Card>
    </div>
  );
}
