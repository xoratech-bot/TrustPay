import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Check,
  ChevronRight,
  Clock,
  FileText,
  History,
  Lock,
  Scale,
  Send,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useMemo } from "react";
import { PageHeader } from "@/components/tp/app-shell";
import { Amount, Card, DemoTag, IconTile, NetworkBadge, SectionTitle } from "@/components/tp/bits";
import { ContractListItem, ContractTable } from "@/components/tp/contract-list";
import { StatusBadge } from "@/components/tp/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { DEMO_TOKEN, DEMO_VOLUME, ME } from "@/lib/trustpay/mock-data";
import { allowedActions, LOCKED_STATUSES } from "@/lib/trustpay/rules";
import { myRole, useContracts } from "@/lib/trustpay/store";
import { formatDateTime, formatShortDate, sumMinor } from "@/lib/trustpay/format";
import { locale, t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/tableau-de-bord")({
  head: () => ({
    meta: [
      { title: t("Dashboard — TrustPay", "Tableau de bord — TrustPay") },
      {
        name: "description",
        content: t(
          "Funds in escrow, active contracts, required actions and open disputes.",
          "Fonds en escrow, contrats actifs, actions requises et litiges ouverts.",
        ),
      },
      { property: "og:title", content: t("Dashboard — TrustPay", "Tableau de bord — TrustPay") },
      {
        property: "og:description",
        content: t(
          "Funds in escrow, active contracts, required actions and open disputes.",
          "Fonds en escrow, contrats actifs, actions requises et litiges ouverts.",
        ),
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

function useToday() {
  return useMemo(() => {
    const s = new Intl.DateTimeFormat(locale(), {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date());
    return s.charAt(0).toUpperCase() + s.slice(1);
  }, []);
}

function Dashboard() {
  const contracts = useContracts();
  const today = useToday();
  const locked = contracts.filter((c) => LOCKED_STATUSES.includes(c.status));
  const lockedTotal = sumMinor(locked.map((c) => c.amountMinor));
  const active = contracts.filter(
    (c) => !["RELEASED", "REFUNDED", "EXPIRED", "CANCELLED"].includes(c.status),
  );
  const required = contracts.filter((c) =>
    allowedActions(c, myRole(c)).some((a) => a !== "CANCEL" && a !== "ADD_EVIDENCE"),
  );
  const disputes = contracts.filter((c) => c.status === "DISPUTED");
  const next = required.find((c) => c.status === "DELIVERED") ?? required[0];
  const recent = [...contracts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const lastFunded = contracts
    .flatMap((c) => c.events.filter((e) => e.action === "FUNDED").map((e) => ({ c, e })))
    .sort((a, b) => b.e.timestamp.localeCompare(a.e.timestamp))[0];
  const max = Math.max(...DEMO_VOLUME.map((d) => d.v));

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow={today}
        title={
          <>
            <span className="lg:hidden">
              {t("Hello", "Bonjour")} {ME.displayName.split(" ")[0]},
              <br />
              <span className="text-[26px]">
                {t("Your commitments, under control.", "Vos engagements, sous contrôle.")}
              </span>
            </span>
            <span className="hidden lg:inline">
              {t("Hello", "Bonjour")} {ME.displayName.split(" ")[0]}
            </span>
          </>
        }
      />

      {/* Mobile hero */}
      <Card glass className="relative overflow-hidden p-5 lg:hidden">
        <span
          className="pointer-events-none absolute -top-16 -right-12 size-44 rounded-full bg-primary/25 blur-3xl"
          aria-hidden="true"
        />
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Lock className="size-3.5" aria-hidden="true" />{" "}
            {t("Funds locked in escrow", "Fonds verrouillés en escrow")}
          </p>
          <NetworkBadge />
        </div>
        <Amount
          minor={lockedTotal}
          decimals={DEMO_TOKEN.decimals}
          symbol="TPT"
          size="lg"
          className="mt-3"
        />
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 font-semibold text-success-text">
            <Check className="size-3.5" aria-hidden="true" />{" "}
            {t("Simulated on-chain state", "État on-chain simulé")}
          </span>
          · {locked.length} {t("contracts", "contrats")} <DemoTag />
        </p>
        <Sparkline values={DEMO_VOLUME.slice(0, 11).map((d) => d.v)} />
      </Card>

      <div className="mt-4 grid grid-cols-4 gap-3 lg:hidden">
        {[
          { to: "/escrows", label: t("Deposit", "Déposer"), icon: Send, tone: "primary" as const },
          {
            to: "/contrats",
            label: t("Evidence", "Preuve"),
            icon: Upload,
            tone: "violet" as const,
          },
          { to: "/litiges", label: t("Disputes", "Litiges"), icon: Scale, tone: "danger" as const },
          {
            to: "/historique",
            label: t("History", "Historique"),
            icon: History,
            tone: "success" as const,
          },
        ].map((a) => (
          <Link
            key={a.label}
            to={a.to}
            className="glass lift flex flex-col items-center gap-2 rounded-2xl px-1 py-3 text-xs font-semibold"
          >
            <IconTile icon={a.icon} tone={a.tone} />
            {a.label}
          </Link>
        ))}
      </div>

      {/* Desktop stats */}
      <div className="hidden gap-4 lg:grid lg:grid-cols-4">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-primary p-5 text-primary-foreground shadow-primary">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium opacity-90">
            <Lock className="size-3.5" aria-hidden="true" />{" "}
            {t("Funds in escrow", "Fonds en escrow")}
          </p>
          <Amount
            minor={lockedTotal}
            decimals={DEMO_TOKEN.decimals}
            symbol="TPT"
            size="lg"
            className="mt-2"
          />
          <p className="mt-2 inline-flex items-center gap-1 text-xs opacity-90">
            <Check className="size-3.5" aria-hidden="true" />{" "}
            {t("Demo data", "Données de démonstration")}
          </p>
          <ShieldCheck
            className="absolute -right-3 -bottom-3 size-24 opacity-15"
            aria-hidden="true"
          />
        </div>
        <Stat
          icon={FileText}
          tone="primary"
          label={t("Active contracts", "Contrats actifs")}
          value={active.length}
          hint={t(
            `${contracts.filter((c) => c.status === "DELIVERED").length} awaiting review`,
            `${contracts.filter((c) => c.status === "DELIVERED").length} en attente de revue`,
          )}
        />
        <Stat
          icon={Clock}
          tone="warning"
          label={t("Action required", "Action requise")}
          value={required.length}
          hint={
            next
              ? `${next.title.split(" — ")[0]}`
              : t("No action waiting", "Aucune action en attente")
          }
        />
        <Stat
          icon={Scale}
          tone="danger"
          label={t("Open disputes", "Litiges ouverts")}
          value={disputes.length}
          hint={
            disputes[0]?.dispute
              ? t(
                  `Decision before ${formatShortDate(disputes[0].dispute.decisionDueAt)}`,
                  `Décision avant le ${formatShortDate(disputes[0].dispute.decisionDueAt)}`,
                )
              : t("No dispute", "Aucun litige")
          }
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card className="hidden p-5 lg:block">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-bold tracking-tight">
              {t("Secured volume", "Volume sécurisé")}
            </h2>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              {t("Last 12 months", "12 derniers mois")} <DemoTag />
            </span>
          </div>
          <div
            className="mt-10 flex items-end gap-2"
            role="img"
            aria-label={t(
              "Secured volume by month, demo data",
              "Volume sécurisé par mois, données de démonstration",
            )}
          >
            {DEMO_VOLUME.map((d, i) => {
              const current = i === 10;
              return (
                <div key={i} className="flex flex-1 flex-col items-center gap-2">
                  <div className="relative flex h-40 w-full items-end">
                    {current ? (
                      <span className="absolute -top-8 left-1/2 -translate-x-1/2 rounded-lg bg-foreground px-2 py-1 text-[10px] font-semibold whitespace-nowrap text-background">
                        {d.v.toLocaleString(locale())} TPT
                      </span>
                    ) : null}
                    <div
                      className={cn(
                        "w-full rounded-lg transition-all duration-200",
                        current ? "bg-primary" : "bg-primary/20",
                      )}
                      style={{ height: `${Math.max(4, (d.v / max) * 100)}%` }}
                    />
                  </div>
                  <span className="text-[11px] text-muted-foreground">{d.m}</span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-[17px] font-bold tracking-tight">
            {t("Next action", "Prochaine action")}
          </h2>
          {next ? (
            <div className="mt-4 rounded-2xl border border-border bg-primary-soft p-4">
              <div className="flex items-center justify-between gap-2">
                <StatusBadge status={next.status} />
                <span className="font-mono text-[11px] text-muted-foreground">
                  #{next.reference}
                </span>
              </div>
              <p className="mt-3 font-semibold">
                {nextLabel(next.status)} — {next.title}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {next.evidence.length === 1
                  ? t("1 evidence item attached", "1 preuve jointe")
                  : t(
                      `${next.evidence.length} evidence items attached`,
                      `${next.evidence.length} preuves jointes`,
                    )}{" "}
                · {t("due", "échéance")} {formatShortDate(next.dueAt)}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Link
                  to="/contrats/$contractId"
                  params={{ contractId: next.id }}
                  className={buttonVariants({ size: "sm", className: "h-10" })}
                >
                  {t("Review", "Examiner")}
                </Link>
                <Link
                  to="/contrats"
                  className={buttonVariants({ variant: "outline", size: "sm", className: "h-10" })}
                >
                  {t("All contracts", "Tous les contrats")}
                </Link>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              {t(
                "Nothing is waiting on you right now.",
                "Aucune action ne vous attend pour le moment.",
              )}
            </p>
          )}
          {lastFunded ? (
            <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
              <span className="inline-flex size-5 items-center justify-center rounded-md bg-success-soft text-success-text">
                <Check className="size-3.5" aria-hidden="true" />
              </span>
              {t("Deposit", "Dépôt")} #{lastFunded.c.reference} ·{" "}
              {formatDateTime(lastFunded.e.timestamp)}
              <DemoTag />
            </p>
          ) : null}
        </Card>
      </div>

      <section className="mt-6">
        <SectionTitle
          action={
            <Link
              to="/contrats"
              className="inline-flex items-center gap-0.5 text-sm font-semibold text-primary"
            >
              {t("See all", "Voir tout")} <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          }
        >
          {t("Recent contracts", "Contrats récents")}
        </SectionTitle>
        <div className="flex flex-col gap-3 lg:hidden">
          {recent.slice(0, 4).map((c) => (
            <ContractListItem key={c.id} c={c} />
          ))}
        </div>
        <Card className="hidden lg:block">
          <ContractTable contracts={recent.slice(0, 5)} />
        </Card>
      </section>
    </div>
  );
}

function nextLabel(s: string) {
  switch (s) {
    case "DELIVERED":
      return t("Review the delivery", "Valider la livraison");
    case "PENDING_ACCEPTANCE":
      return t("Accept the terms", "Accepter les conditions");
    case "ACCEPTED":
      return t("Fund the escrow", "Financer l'escrow");
    case "DRAFT":
      return t("Send the draft", "Envoyer le brouillon");
    case "FUNDED":
      return t("Start execution", "Démarrer l'exécution");
    default:
      return t("Follow", "Suivre");
  }
}

function Stat({
  icon,
  tone,
  label,
  value,
  hint,
}: {
  icon: typeof Lock;
  tone: "primary" | "warning" | "danger";
  label: string;
  value: number;
  hint: string;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <IconTile icon={icon} tone={tone} className="size-9" />
      </div>
      <p className="tabular mt-1 text-3xl font-bold">{value}</p>
      <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p>
    </Card>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 300, 56 - (v / max) * 48] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  return (
    <svg
      viewBox="0 0 300 64"
      preserveAspectRatio="none"
      className="-mx-5 -mb-5 mt-3 block h-20 w-[calc(100%+2.5rem)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="tp-spark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L300 64 L0 64 Z`} fill="url(#tp-spark)" />
      <path
        d={line}
        fill="none"
        stroke="var(--primary)"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
