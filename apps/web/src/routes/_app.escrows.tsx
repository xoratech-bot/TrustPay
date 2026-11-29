import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, Lock, ShieldCheck, Wallet } from "lucide-react";
import { PageHeader } from "@/components/tp/app-shell";
import { Amount, Card, DemoTag, EmptyState, IconTile } from "@/components/tp/bits";
import { StatusBadge } from "@/components/tp/status-badge";
import { DEMO_TOKEN } from "@/lib/trustpay/mock-data";
import { LOCKED_STATUSES } from "@/lib/trustpay/rules";
import { useContracts } from "@/lib/trustpay/store";
import { sumMinor } from "@/lib/trustpay/format";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/_app/escrows")({
  head: () => ({
    meta: [
      { title: "Escrows — TrustPay" },
      {
        name: "description",
        content: t(
          "Locked funds and expected deposits in TrustPay escrows on Solana Devnet.",
          "Fonds verrouillés et dépôts attendus dans les escrows TrustPay sur Solana Devnet.",
        ),
      },
      { property: "og:title", content: "Escrows — TrustPay" },
      {
        property: "og:description",
        content: t(
          "Locked funds and expected deposits in TrustPay escrows on Solana Devnet.",
          "Fonds verrouillés et dépôts attendus dans les escrows TrustPay sur Solana Devnet.",
        ),
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Escrows,
});

function Escrows() {
  const contracts = useContracts();
  const locked = contracts.filter((c) => LOCKED_STATUSES.includes(c.status));
  const toFund = contracts.filter((c) => c.status === "ACCEPTED");
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow={t("Solana Devnet · TPT test token", "Solana Devnet · token de test TPT")}
        title="Escrows"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Card glass className="p-5">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Lock className="size-3.5" aria-hidden="true" /> {t("Committed funds", "Fonds engagés")}
          </p>
          <Amount
            minor={sumMinor(locked.map((c) => c.amountMinor))}
            decimals={DEMO_TOKEN.decimals}
            symbol="TPT"
            size="lg"
            className="mt-2"
          />
          <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            {locked.length === 1
              ? t("1 active escrow", "1 escrow actif")
              : t(`${locked.length} active escrows`, `${locked.length} escrows actifs`)}{" "}
            <DemoTag />
          </p>
        </Card>
        <Card className="p-5">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Wallet className="size-3.5" aria-hidden="true" />{" "}
            {t("Expected deposits", "Dépôts attendus")}
          </p>
          <Amount
            minor={sumMinor(toFund.map((c) => c.amountMinor))}
            decimals={DEMO_TOKEN.decimals}
            symbol="TPT"
            size="lg"
            className="mt-2"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            {toFund.length === 1
              ? t(
                  "1 accepted contract, waiting for funding",
                  "1 contrat accepté, en attente de financement",
                )
              : t(
                  `${toFund.length} accepted contracts, waiting for funding`,
                  `${toFund.length} contrats acceptés, en attente de financement`,
                )}
          </p>
        </Card>
      </div>

      {toFund.length > 0 ? (
        <section className="mt-6">
          <h2 className="mb-3 text-[17px] font-bold tracking-tight">
            {t("To fund", "À financer")}
          </h2>
          <div className="flex flex-col gap-3">
            {toFund.map((c) => (
              <Link
                key={c.id}
                to="/contrats/$contractId"
                params={{ contractId: c.id }}
                className="surface grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl p-4"
              >
                <IconTile icon={ShieldCheck} />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{c.title}</p>
                  <p className="text-xs text-muted-foreground">
                    #{c.reference} ·{" "}
                    {t(
                      `both parties accepted v${c.version}`,
                      `les deux parties ont accepté la v${c.version}`,
                    )}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
                  {t("Secure", "Sécuriser")} <ChevronRight className="size-4" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-6">
        <h2 className="mb-3 text-[17px] font-bold tracking-tight">
          {t("Active escrows", "Escrows actifs")}
        </h2>
        {locked.length === 0 ? (
          <Card>
            <EmptyState
              icon={Lock}
              title={t("No funds locked", "Aucun fonds verrouillé")}
              text={t(
                "Funds will appear here once the deposit is confirmed on-chain.",
                "Les fonds apparaîtront ici une fois le dépôt confirmé sur la chaîne.",
              )}
            />
          </Card>
        ) : (
          <Card className="divide-y divide-border">
            {locked.map((c) => (
              <Link
                key={c.id}
                to="/contrats/$contractId"
                params={{ contractId: c.id }}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 hover:bg-muted/50 sm:grid-cols-[minmax(0,1fr)_auto_auto]"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold">{c.title}</p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">
                    PDA {c.escrowPda ?? "—"} · {t("simulated", "simulé")}
                  </p>
                </div>
                <span className="hidden sm:inline-flex">
                  <StatusBadge status={c.status} />
                </span>
                <Amount
                  minor={c.amountMinor}
                  decimals={c.tokenDecimals}
                  symbol={c.tokenSymbol}
                  size="sm"
                />
              </Link>
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}
