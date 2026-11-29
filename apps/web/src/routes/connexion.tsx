import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Logo } from "@/components/tp/logo";
import { ThemeToggleButton } from "@/components/tp/theme-switch";
import { LanguageToggleButton } from "@/components/tp/language-switch";
import { WalletPanel } from "@/components/tp/wallet-panel";
import { buttonVariants } from "@/components/ui/button-variants";
import { useWallet } from "@/lib/wallet";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/connexion")({
  head: () => ({
    meta: [
      { title: "Connect wallet — TrustPay" },
      {
        name: "description",
        content:
          "Connect your Solana Devnet wallet to sign deposits. No private key is ever requested.",
      },
      { property: "og:title", content: "Connect wallet — TrustPay" },
      {
        property: "og:description",
        content: "Connect your Solana Devnet wallet to sign deposits.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Connect,
});

function Connect() {
  const w = useWallet();
  return (
    <div className="flex min-h-dvh flex-col px-4 py-5 sm:px-6">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link to="/" aria-label={t("TrustPay home", "Accueil TrustPay")}>
          <Logo />
        </Link>
        <div className="flex items-center gap-2">
          <LanguageToggleButton />
          <ThemeToggleButton />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
        <h1 className="text-3xl font-bold tracking-tight">
          {t("Sign with confidence", "Signer en confiance")}
        </h1>
        <p className="mt-2 text-muted-foreground">
          {t("Your wallet signs, never the server.", "Le wallet signe, jamais le serveur.")}
        </p>
        <div className="mt-6">
          <WalletPanel />
        </div>
        {w.sessionToken ? (
          <Link
            to="/workspace"
            className={buttonVariants({ size: "lg", className: "mt-4 w-full" })}
          >
            {t("Open live workspace", "Ouvrir l'espace connecté")} <ChevronRight />
          </Link>
        ) : null}
      </main>
    </div>
  );
}
