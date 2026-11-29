import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ChevronLeft,
  FileText,
  History,
  Loader2,
  Lock,
  MessageSquare,
  Scale,
  Send,
  Split,
  Undo2,
  Upload,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Amount, Card, DemoTag, Initials, SectionTitle, IconTile } from "@/components/tp/bits";
import { TextActionDialog } from "@/components/tp/contract-dialogs";
import { Pill } from "@/components/tp/status-badge";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { daysUntil, formatShortDate } from "@/lib/trustpay/format";
import { allowedActions } from "@/lib/trustpay/rules";
import { demoApi, myRole, useContracts } from "@/lib/trustpay/store";
import type { DisputeOutcome, Perspective } from "@/lib/trustpay/types";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/_app/litiges/$disputeId")({
  head: ({ params }) => ({
    meta: [
      {
        title: t(`Dispute ${params.disputeId} — TrustPay`, `Litige ${params.disputeId} — TrustPay`),
      },
      {
        name: "description",
        content: t(
          "Dispute case: frozen funds, arbitrator, evidence and outcomes the contract allows.",
          "Dossier de litige : fonds gelés, arbitre, preuves et issues prévues par le contrat.",
        ),
      },
      {
        property: "og:title",
        content: t(
          `Dispute ${params.disputeId} — TrustPay`,
          `Litige ${params.disputeId} — TrustPay`,
        ),
      },
      {
        property: "og:description",
        content: t(
          "Dispute case: frozen funds, arbitrator, evidence and outcomes the contract allows.",
          "Dossier de litige : fonds gelés, arbitre, preuves et issues prévues par le contrat.",
        ),
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DisputeDetail,
});

function DisputeDetail() {
  const { disputeId } = Route.useParams();
  const c = useContracts().find((x) => x.dispute?.id === disputeId);
  const [who, setWho] = useState<Perspective | null>(null);
  const [evOpen, setEvOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);

  if (!c || !c.dispute) {
    return (
      <Card className="p-10 text-center">
        <p className="font-semibold">{t("Case not found", "Dossier introuvable")}</p>
        <Link to="/litiges" className={buttonVariants({ className: "mt-5" })}>
          {t("Back to disputes", "Retour aux litiges")}
        </Link>
      </Card>
    );
  }
  const d = c.dispute;
  const view: Perspective = who ?? myRole(c);
  const actions = allowedActions(c, view);
  const decided = d.status === "DECIDED";
  const total = 5;
  const left = Math.max(0, daysUntil(d.decisionDueAt));
  const pct = Math.min(100, Math.max(8, ((total - Math.min(left, total)) / total) * 100));

  const addEvidence = async (title: string) => {
    if (view === "arbitrator") return;
    setPending("ev");
    try {
      await demoApi.addEvidence(c.id, view, title);
      toast.success(t("Evidence added to the case.", "Preuve ajoutée au dossier."));
      setEvOpen(false);
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message
          : t("The evidence could not be added.", "La preuve n'a pas pu être ajoutée."),
      );
    } finally {
      setPending(null);
    }
  };
  const decide = async (o: DisputeOutcome) => {
    setPending(o);
    try {
      await demoApi.decide(c.id, o);
      toast.success(
        t(
          "Decision recorded (demo, simulated execution).",
          "Décision enregistrée (démo, exécution simulée).",
        ),
      );
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message
          : t("The decision could not be recorded.", "La décision n'a pas pu être enregistrée."),
      );
    } finally {
      setPending(null);
    }
  };

  const outcomes: { o: DisputeOutcome; label: string; icon: typeof Send; enabled: boolean }[] = [
    { o: "RELEASE", label: t("Release", "Libération"), icon: Send, enabled: true },
    { o: "REFUND", label: t("Refund", "Remboursement"), icon: Undo2, enabled: true },
    { o: "SPLIT", label: t("Split", "Partage"), icon: Split, enabled: c.splitAllowed },
  ];

  return (
    <div className="animate-rise mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between">
        <Link
          to="/litiges"
          aria-label={t("Back to disputes", "Retour aux litiges")}
          className="inline-flex size-10 items-center justify-center rounded-xl border border-border bg-card"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <p className="text-sm font-semibold">{t("Dispute case", "Dossier de litige")}</p>
        <Link
          to="/contrats/$contractId"
          params={{ contractId: c.id }}
          aria-label={t("View the contract", "Voir le contrat")}
          className="inline-flex size-10 items-center justify-center rounded-xl border border-border bg-card"
        >
          <History className="size-[18px]" />
        </Link>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-border px-4 py-3">
        <DemoTag />
        <span className="text-xs text-muted-foreground">{t("View as", "Voir en tant que")}</span>
        <div
          role="radiogroup"
          aria-label={t("Demo perspective", "Perspective de démonstration")}
          className="inline-flex rounded-xl bg-muted p-1"
        >
          {(
            [
              ["buyer", t("Buyer", "Acheteur")],
              ["seller", t("Seller", "Vendeur")],
              ["arbitrator", t("Arbitrator", "Arbitre")],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              onClick={() => setWho(v)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold",
                view === v ? "bg-card shadow-card" : "text-muted-foreground",
              )}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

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
      <h1 className="mt-2 text-2xl font-bold tracking-tight">{c.title}</h1>

      <Card glass className="relative mt-4 overflow-hidden p-5">
        <p
          className={cn(
            "inline-flex items-center gap-1.5 text-sm font-semibold",
            decided ? "text-muted-foreground" : "text-danger-text",
          )}
        >
          <Lock className="size-4" aria-hidden="true" />{" "}
          {decided
            ? t("Funds released by decision", "Fonds débloqués par décision")
            : t("Funds frozen", "Fonds gelés")}
        </p>
        <Amount
          minor={c.amountMinor}
          decimals={c.tokenDecimals}
          symbol={c.tokenSymbol}
          size="lg"
          className="mt-2"
        />
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Neither party can move them alone.", "Aucune partie ne peut les déplacer seule.")}
        </p>
        {!decided ? (
          <>
            <div
              className="mt-4 h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={Math.round(pct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t("Decision deadline progress", "Avancement du délai de décision")}
            >
              <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-2 flex justify-between text-xs text-muted-foreground">
              <span>{t("Decision expected", "Décision attendue")}</span>
              <span className="font-semibold text-foreground">
                {t(
                  `by ${formatShortDate(d.decisionDueAt)} · ${left} days left`,
                  `avant le ${formatShortDate(d.decisionDueAt)} · ${left} j restants`,
                )}
              </span>
            </p>
          </>
        ) : (
          <p className="mt-3 text-sm font-semibold">
            {t("Outcome", "Issue")} :{" "}
            {d.decision === "RELEASE"
              ? t("release to the seller", "libération au vendeur")
              : d.decision === "REFUND"
                ? t("refund to the buyer", "remboursement à l'acheteur")
                : t("split of the funds", "partage des fonds")}{" "}
            <DemoTag className="ml-1" />
          </p>
        )}
      </Card>

      <Card className="mt-4 flex items-center gap-3 p-4">
        <Initials text={d.arbitrator.initials} tone="warm" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {t("Arbitrator", "Arbitre")} : {d.arbitrator.displayName}
          </p>
          <p className="text-xs text-muted-foreground">
            {t(
              "Named at creation · independent of the parties",
              "Désigné à la création · indépendant des parties",
            )}
          </p>
        </div>
        <Scale className="size-5 text-primary" aria-hidden="true" />
      </Card>

      <Card className="mt-4 p-5">
        <p className="text-sm font-semibold">{t("Reason", "Motif")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{d.reason}</p>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("Opened by", "Ouvert par")}{" "}
          {d.openedBy === "buyer" ? c.buyer.displayName : c.seller.displayName}
        </p>
      </Card>

      <section className="mt-6">
        <SectionTitle
          action={
            <span className="text-xs text-muted-foreground">
              {c.evidence.length === 1
                ? t("1 item", "1 pièce")
                : t(`${c.evidence.length} items`, `${c.evidence.length} pièces`)}
            </span>
          }
        >
          {t("Evidence filed", "Preuves déposées")}
        </SectionTitle>
        <Card className="px-4">
          <ul className="divide-y divide-border">
            {c.evidence.map((e) => (
              <li
                key={e.id}
                className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 py-3"
              >
                <IconTile
                  icon={
                    e.type === "message"
                      ? MessageSquare
                      : e.type === "report"
                        ? AlertTriangle
                        : FileText
                  }
                  tone={e.type === "report" ? "danger" : "neutral"}
                  className="size-9 rounded-lg"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{e.title}</p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">
                    {e.submittedBy === "seller" ? t("Seller", "Vendeur") : t("Buyer", "Acheteur")} ·
                    sha256 {e.contentHash} · {formatShortDate(e.submittedAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <p className="mt-2 text-xs text-muted-foreground">
          {t(
            "A single image is never treated as conclusive proof: date, author and fingerprint are kept for arbitration.",
            "Une simple image n'est jamais considérée comme une preuve définitive : date, auteur et empreinte sont conservés pour l'arbitrage.",
          )}
        </p>
      </section>

      <section className="mt-6">
        <h2 className="mb-3 text-sm font-semibold text-muted-foreground">
          {t("Outcomes the contract allows", "Issues prévues par le contrat")}
        </h2>
        <div className="grid grid-cols-3 gap-2">
          {outcomes.map(({ o, label, icon: Icon, enabled }) => {
            const canDecide = actions.includes("DECIDE") && enabled;
            return (
              <button
                key={o}
                type="button"
                disabled={!canDecide || !!pending}
                onClick={() => decide(o)}
                className={cn(
                  "surface flex flex-col items-center gap-1.5 rounded-2xl px-2 py-3 text-xs font-semibold transition-colors",
                  canDecide ? "hover:border-primary hover:text-primary" : "opacity-60",
                  d.decision === o && "border-primary text-primary",
                )}
                aria-label={
                  canDecide
                    ? t(`Decide: ${label}`, `Décider : ${label}`)
                    : `${label}${enabled ? "" : t(" (not provided for in the contract)", " (non prévu par le contrat)")}`
                }
              >
                {pending === o ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Icon className="size-4" aria-hidden="true" />
                )}
                {label}
                {!enabled ? (
                  <span className="text-[10px] font-normal text-muted-foreground">
                    {t("Not provided", "Non prévu")}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {view === "arbitrator"
            ? decided
              ? t("The decision has been issued.", "La décision a été rendue.")
              : t(
                  "As the arbitrator, choose an outcome the contract allows. Execution is simulated in the demo.",
                  "En tant qu'arbitre, choisissez une issue prévue par le contrat. Exécution simulée dans la démo.",
                )
            : t(
                "Only the authorized arbitrator can choose an outcome.",
                "Seul l'arbitre autorisé peut choisir une issue.",
              )}
        </p>
      </section>

      {actions.includes("ADD_EVIDENCE") && view !== "arbitrator" ? (
        <Button size="lg" className="mt-6 w-full" onClick={() => setEvOpen(true)}>
          <Upload /> {t("Add evidence", "Ajouter une preuve")}
        </Button>
      ) : null}

      <TextActionDialog
        kind="evidence"
        open={evOpen}
        onOpenChange={setEvOpen}
        pending={pending === "ev"}
        onConfirm={addEvidence}
      />
    </div>
  );
}
