import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/tp/app-shell";
import { Card, Initials } from "@/components/tp/bits";
import { ThemeSwitch } from "@/components/tp/theme-switch";
import { WalletPanel } from "@/components/tp/wallet-panel";
import { ME } from "@/lib/trustpay/mock-data";
import { resetDemo } from "@/lib/trustpay/store";
import { Button } from "@/components/ui/button";
import { DemoTag } from "@/components/tp/bits";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { LanguageSwitch } from "@/components/tp/language-switch";

export const Route = createFileRoute("/_app/parametres")({
  head: () => ({
    meta: [
      { title: "Settings — TrustPay" },
      {
        name: "description",
        content: "Profile, language, appearance (light, dark or system theme) and wallet.",
      },
      { property: "og:title", content: "Settings — TrustPay" },
      {
        property: "og:description",
        content: "Profile, language, appearance (light, dark or system theme) and wallet.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Settings,
});

function Settings() {
  return (
    <div className="animate-rise mx-auto max-w-2xl space-y-4">
      <PageHeader eyebrow={t("Account", "Compte")} title={t("Settings", "Paramètres")} />
      <Card className="flex items-center gap-4 p-5">
        <Initials text={ME.initials} className="size-12 text-sm" />
        <div>
          <p className="font-semibold">{ME.displayName}</p>
          <p className="text-xs text-muted-foreground">
            {t("Demo profile", "Profil de démonstration")}
          </p>
        </div>
      </Card>
      <Card className="p-5">
        <h2 className="font-semibold">{t("Language", "Langue")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Choose the interface language.", "Choisissez la langue de l'interface.")}
        </p>
        <LanguageSwitch className="mt-4" />
      </Card>
      <Card className="p-5">
        <h2 className="font-semibold">{t("Appearance", "Apparence")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t(
            "Choose the interface theme. \u201cSystem\u201d follows your device setting.",
            "Choisissez le thème de l'interface. « Système » suit le réglage de votre appareil.",
          )}
        </p>
        <ThemeSwitch className="mt-4" />
      </Card>
      <WalletPanel />
      <Card className="p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          {t("Demo data", "Données de démonstration")} <DemoTag />
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t(
            "Demo contracts are stored in this browser only. You can return to the initial dataset.",
            "Les contrats de la démo sont enregistrés dans ce navigateur uniquement. Vous pouvez revenir au jeu de données initial.",
          )}
        </p>
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => {
            resetDemo();
            toast.success(t("Demo reset.", "Démo réinitialisée."));
          }}
        >
          <RotateCcw /> {t("Reset demo", "Réinitialiser la démo")}
        </Button>
      </Card>
    </div>
  );
}
