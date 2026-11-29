import { createFileRoute, Link } from "@tanstack/react-router";
import { History } from "lucide-react";
import { PageHeader } from "@/components/tp/app-shell";
import { Card, DemoTag, EmptyState } from "@/components/tp/bits";
import { formatDateTime } from "@/lib/trustpay/format";
import { useContracts } from "@/lib/trustpay/store";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/_app/historique")({
  head: () => ({
    meta: [
      { title: "History — TrustPay" },
      {
        name: "description",
        content: "Chronological log of every important action on your contracts.",
      },
      { property: "og:title", content: "History — TrustPay" },
      {
        property: "og:description",
        content: "Chronological log of every important action on your contracts.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HistoryPage,
});

function HistoryPage() {
  const rows = useContracts()
    .flatMap((c) => c.events.map((e) => ({ c, e })))
    .sort((a, b) => b.e.timestamp.localeCompare(a.e.timestamp));
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-2">
            {t("Audit log", "Journal d'audit")} <DemoTag />
          </span>
        }
        title={t("History", "Historique")}
      />
      {rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={History}
            title={t("No activity", "Aucune activité")}
            text={t(
              "Actions on your contracts will appear here.",
              "Les actions sur vos contrats apparaîtront ici.",
            )}
          />
        </Card>
      ) : (
        <Card className="divide-y divide-border">
          {rows.map(({ c, e }) => (
            <div
              key={`${c.id}-${e.id}`}
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-4 py-3.5 sm:px-5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{e.label}</p>
                <p className="truncate text-xs text-muted-foreground">
                  <Link
                    to="/contrats/$contractId"
                    params={{ contractId: c.id }}
                    className="font-semibold text-primary"
                  >
                    #{c.reference}
                  </Link>{" "}
                  · {e.actor}
                  {e.detail ? ` · ${e.detail}` : ""}
                </p>
              </div>
              <time
                dateTime={e.timestamp}
                className="text-xs whitespace-nowrap text-muted-foreground"
              >
                {formatDateTime(e.timestamp)}
              </time>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
