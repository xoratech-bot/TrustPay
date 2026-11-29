import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, Lock, Scale } from "lucide-react";
import { PageHeader } from "@/components/tp/app-shell";
import { Amount, Card, DemoTag, EmptyState, IconTile } from "@/components/tp/bits";
import { Pill } from "@/components/tp/status-badge";
import { daysUntil, formatShortDate } from "@/lib/trustpay/format";
import { useContracts } from "@/lib/trustpay/store";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/_app/litiges/")({
  head: () => ({
    meta: [
      { title: t("Disputes — TrustPay", "Litiges — TrustPay") },
      {
        name: "description",
        content: t(
          "Dispute cases: frozen funds, evidence, arbitrator and next steps.",
          "Dossiers de litige : fonds gelés, preuves, arbitre et prochaines étapes.",
        ),
      },
      { property: "og:title", content: t("Disputes — TrustPay", "Litiges — TrustPay") },
      {
        property: "og:description",
        content: t(
          "Dispute cases: frozen funds, evidence, arbitrator and next steps.",
          "Dossiers de litige : fonds gelés, preuves, arbitre et prochaines étapes.",
        ),
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Disputes,
});

function Disputes() {
  const list = useContracts().filter((c) => c.dispute);
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-2">
            {list.length === 1
              ? t("1 case", "1 dossier")
              : t(`${list.length} cases`, `${list.length} dossiers`)}{" "}
            <DemoTag />
          </span>
        }
        title={t("Disputes", "Litiges")}
      />
      <p className="mb-5 max-w-2xl text-sm text-muted-foreground">
        {t(
          "While a dispute is open, the funds stay frozen in escrow. An arbitrator named when the contract was created reviews both parties' evidence and chooses an outcome the contract already allows.",
          "Pendant un litige, les fonds restent gelés dans l'escrow. Un arbitre désigné à la création du contrat examine les preuves des deux parties et choisit une issue prévue par le contrat.",
        )}
      </p>
      {list.length === 0 ? (
        <Card>
          <EmptyState
            icon={Scale}
            title={t("No disputes", "Aucun litige")}
            text={t(
              "All of your contracts are proceeding without a disagreement.",
              "Tous vos contrats se déroulent sans désaccord.",
            )}
          />
        </Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {list.map((c) => {
            const d = c.dispute!;
            const decided = d.status === "DECIDED";
            return (
              <Link
                key={d.id}
                to="/litiges/$disputeId"
                params={{ disputeId: d.id }}
                className="surface rounded-2xl p-4 lift"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-muted-foreground">
                    #{d.reference} · #{c.reference}
                  </span>
                  {decided ? (
                    <Pill tone="success" icon={Scale}>
                      {t("Decision issued", "Décision rendue")}
                    </Pill>
                  ) : (
                    <Pill tone="warning" icon={Scale}>
                      {t("Under review", "En examen")}
                    </Pill>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                  <IconTile icon={Lock} tone={decided ? "neutral" : "danger"} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{c.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {t("Arbitrator", "Arbitre")} {d.arbitrator.displayName} ·{" "}
                      {decided
                        ? t(
                            `decided on ${formatShortDate(d.decidedAt!)}`,
                            `décidé le ${formatShortDate(d.decidedAt!)}`,
                          )
                        : t(
                            `${Math.max(0, daysUntil(d.decisionDueAt))} days left`,
                            `${Math.max(0, daysUntil(d.decisionDueAt))} j restants`,
                          )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Amount
                      minor={c.amountMinor}
                      decimals={c.tokenDecimals}
                      symbol={c.tokenSymbol}
                      size="sm"
                    />
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
