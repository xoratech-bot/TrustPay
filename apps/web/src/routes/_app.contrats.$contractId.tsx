import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FileCheck2,
  FileText,
  Gavel,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Play,
  Scale,
  Send,
  ShieldCheck,
  Split,
  Upload,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { WalletChip } from "@/components/tp/app-shell";
import {
  Amount,
  Card,
  DemoTag,
  IconTile,
  Initials,
  NetworkBadge,
  SectionTitle,
} from "@/components/tp/bits";
import {
  AcceptDialog,
  FundDialog,
  ReleaseDialog,
  TextActionDialog,
} from "@/components/tp/contract-dialogs";
import { LifecycleStepper, LifecycleTimeline } from "@/components/tp/lifecycle";
import { StatusBadge } from "@/components/tp/status-badge";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { formatDate, formatDateTime, formatShortDate, shortAddress } from "@/lib/trustpay/format";
import {
  allowedActions,
  CLOSED_STATUSES,
  hasAccepted,
  LOCKED_STATUSES,
  type ContractAction,
} from "@/lib/trustpay/rules";
import { demoApi, myRole, useContract } from "@/lib/trustpay/store";
import type { AuditEvent, Contract, Perspective } from "@/lib/trustpay/types";
import { cn } from "@/lib/utils";
import { t, locale } from "@/lib/i18n";

export const Route = createFileRoute("/_app/contrats/$contractId")({
  head: ({ params }) => ({
    meta: [
      { title: `Contract ${params.contractId} — TrustPay` },
      { name: "description", content: "Contract terms, parties, status, escrow and audit log." },
      { property: "og:title", content: `Contract ${params.contractId} — TrustPay` },
      {
        property: "og:description",
        content: "Contract terms, parties, status, escrow and audit log.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ContractDetail,
  notFoundComponent: () => <NotFound />,
});

function NotFound() {
  return (
    <Card className="p-10 text-center">
      <p className="font-semibold">{t("Contract not found", "Contrat introuvable")}</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {t(
          "This contract does not exist or you do not have access to it.",
          "Ce contrat n'existe pas ou vous n'y avez pas accès.",
        )}
      </p>
      <Link to="/contrats" className={buttonVariants({ className: "mt-5" })}>
        {t("Back to contracts", "Retour aux contrats")}
      </Link>
    </Card>
  );
}

type DialogKind = "accept" | "fund" | "release" | "delivery" | "dispute" | null;

function ContractDetail() {
  const { contractId } = Route.useParams();
  const c = useContract(contractId);
  const router = useRouter();
  const [perspective, setPerspective] = useState<Perspective | null>(null);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [pending, setPending] = useState<ContractAction | null>(null);

  if (!c) return <NotFound />;
  const who: Perspective = perspective ?? myRole(c);
  const actions = allowedActions(c, who);

  const run = async (
    action: ContractAction,
    success: string,
    payload?: { note?: string; reason?: string },
  ) => {
    setPending(action);
    try {
      await demoApi.act(c.id, who, action, payload);
      toast.success(success);
      setDialog(null);
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message
          : t(
              "The action could not be completed. Please try again.",
              "L'action n'a pas pu être effectuée. Réessayez.",
            ),
      );
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="animate-rise">
      {/* Mobile top bar */}
      <div className="mb-4 flex items-center justify-between lg:hidden">
        <button
          type="button"
          onClick={() => router.history.back()}
          aria-label={t("Back", "Retour")}
          className="inline-flex size-10 items-center justify-center rounded-xl border border-border bg-card"
        >
          <ChevronLeft className="size-5" />
        </button>
        <p className="text-sm font-semibold">{t("Contract details", "Détail du contrat")}</p>
        <CopyLinkButton />
      </div>

      {/* Desktop header */}
      <div className="mb-6 hidden items-end justify-between gap-4 lg:flex">
        <div className="min-w-0">
          <nav
            aria-label={t("Breadcrumb", "Fil d'Ariane")}
            className="flex items-center gap-1.5 text-sm text-muted-foreground"
          >
            <Link to="/contrats" className="hover:text-foreground">
              {t("Contracts", "Contrats")}
            </Link>
            <ChevronRight className="size-3.5" aria-hidden="true" />
            <span className="font-mono text-xs">#{c.reference}</span>
          </nav>
          <h1 className="mt-1 truncate text-[28px] font-bold tracking-tight">{c.title}</h1>
        </div>
        <div className="flex items-center gap-3">
          <NetworkBadge />
          <WalletChip />
        </div>
      </div>

      <PerspectiveSwitch value={who} onChange={setPerspective} hasDispute={!!c.dispute} />

      {/* Stepper (desktop) */}
      <Card className="mb-6 hidden px-6 py-5 lg:block">
        <LifecycleStepper contract={c} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        {/* Escrow / summary card */}
        <Card glass className="relative overflow-hidden p-5 sm:p-6">
          <span
            className="pointer-events-none absolute -top-20 -right-16 size-56 rounded-full bg-primary/20 blur-3xl"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between gap-2 lg:hidden">
            <span className="font-mono text-[11px] text-muted-foreground">
              #{c.reference} · v{c.version}
            </span>
            <StatusBadge status={c.status} />
          </div>
          <h2 className="mt-3 text-xl font-bold tracking-tight lg:hidden">{c.title}</h2>

          <div className="mt-4 flex items-center gap-2 lg:mt-0">
            <EscrowHeadline c={c} />
            <span className="hidden lg:inline-flex">
              <StatusBadge status={c.status} />
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <Amount
              minor={c.amountMinor}
              decimals={c.tokenDecimals}
              symbol={c.tokenSymbol}
              size="xl"
            />
            <div className="text-right">
              <p className="text-xs text-muted-foreground">{t("Due date", "Échéance")}</p>
              <p className="font-bold">{formatDate(c.dueAt)}</p>
            </div>
          </div>
          <p className="mt-3 max-w-md text-sm text-muted-foreground">{statusExplanation(c)}</p>

          <div className="mt-4 grid grid-cols-2 gap-2 lg:hidden">
            <PartyMini label={t("Buyer", "Acheteur")} address={c.buyer.walletAddress} />
            <PartyMini label={t("Seller", "Vendeur")} address={c.seller.walletAddress} />
          </div>

          <ActionBar
            c={c}
            who={who}
            actions={actions}
            pending={pending}
            onOpen={setDialog}
            onRun={run}
          />
          <ShieldCheck
            className="pointer-events-none absolute -top-4 -right-4 hidden size-40 text-primary opacity-[0.07] sm:block"
            aria-hidden="true"
          />
        </Card>

        <OnChainCard c={c} />
      </div>

      {/* Mobile timeline */}
      <section className="mt-6 lg:hidden">
        <SectionTitle
          action={
            <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-1 text-[11px] font-semibold text-muted-foreground">
              <ShieldCheck className="size-3" aria-hidden="true" /> {t("History", "Historique")}
            </span>
          }
        >
          {t("Lifecycle", "Cycle de vie")}
        </SectionTitle>
        <Card className="p-5">
          <LifecycleTimeline contract={c} />
        </Card>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <PartiesCard c={c} />
        <AuditCard events={c.events} />
      </div>

      {c.evidence.length > 0 || c.dispute ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          {c.evidence.length > 0 ? <EvidenceCard c={c} /> : null}
          {c.dispute ? (
            <Card className="p-5">
              <SectionTitle>{t("Dispute file", "Dossier de litige")}</SectionTitle>
              <div className="flex items-start gap-3">
                <IconTile icon={Scale} tone="danger" />
                <div className="min-w-0">
                  <p className="font-mono text-xs text-muted-foreground">#{c.dispute.reference}</p>
                  <p className="mt-1 text-sm">{c.dispute.reason}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("Arbitrator", "Arbitre")} : {c.dispute.arbitrator.displayName} ·{" "}
                    {t("decision expected by", "décision attendue avant le")}{" "}
                    {formatShortDate(c.dispute.decisionDueAt)}
                  </p>
                </div>
              </div>
              <Link
                to="/litiges/$disputeId"
                params={{ disputeId: c.dispute.id }}
                className={buttonVariants({ variant: "outline", className: "mt-4 w-full" })}
              >
                {t("Open file", "Ouvrir le dossier")} <ChevronRight />
              </Link>
            </Card>
          ) : null}
        </div>
      ) : null}

      <AcceptDialog
        open={dialog === "accept"}
        onOpenChange={(o) => setDialog(o ? "accept" : null)}
        contract={c}
        pending={pending === "ACCEPT"}
        onConfirm={() =>
          run("ACCEPT", t(`Version ${c.version} accepted.`, `Version ${c.version} acceptée.`))
        }
      />
      <FundDialog
        open={dialog === "fund"}
        onOpenChange={(o) => setDialog(o ? "fund" : null)}
        contract={c}
        pending={pending === "FUND"}
        onConfirm={() =>
          run(
            "FUND",
            t(
              "Simulated deposit recorded (demo, no real transaction).",
              "Dépôt simulé enregistré (démo, aucune transaction réelle).",
            ),
          )
        }
      />
      <ReleaseDialog
        open={dialog === "release"}
        onOpenChange={(o) => setDialog(o ? "release" : null)}
        contract={c}
        pending={pending === "CONFIRM_COMPLETION"}
        onConfirm={() =>
          run(
            "CONFIRM_COMPLETION",
            t(
              "Receipt confirmed. Simulated release (demo).",
              "Réception confirmée. Libération simulée (démo).",
            ),
          )
        }
      />
      <TextActionDialog
        kind="delivery"
        open={dialog === "delivery"}
        onOpenChange={(o) => setDialog(o ? "delivery" : null)}
        pending={pending === "SUBMIT_DELIVERY"}
        onConfirm={(text) =>
          run("SUBMIT_DELIVERY", t("Delivery submitted.", "Livraison soumise."), { note: text })
        }
      />
      <TextActionDialog
        kind="dispute"
        open={dialog === "dispute"}
        onOpenChange={(o) => setDialog(o ? "dispute" : null)}
        pending={pending === "OPEN_DISPUTE"}
        onConfirm={(text) =>
          run(
            "OPEN_DISPUTE",
            t("Dispute opened. Funds are frozen.", "Litige ouvert. Les fonds sont gelés."),
            { reason: text },
          )
        }
      />
    </div>
  );
}

function CopyLinkButton() {
  return (
    <button
      type="button"
      aria-label={t("Copy contract link", "Copier le lien du contrat")}
      onClick={() => {
        void navigator.clipboard
          ?.writeText(window.location.href)
          .then(() => toast.success(t("Link copied.", "Lien copié.")));
      }}
      className="inline-flex size-10 items-center justify-center rounded-xl border border-border bg-card"
    >
      <Link2 className="size-[18px]" />
    </button>
  );
}

function PerspectiveSwitch({
  value,
  onChange,
  hasDispute,
}: {
  value: Perspective;
  onChange: (p: Perspective) => void;
  hasDispute: boolean;
}) {
  const opts: { v: Perspective; label: string }[] = [
    { v: "buyer", label: t("Buyer", "Acheteur") },
    { v: "seller", label: t("Seller", "Vendeur") },
    ...(hasDispute ? [{ v: "arbitrator" as const, label: t("Arbitrator", "Arbitre") }] : []),
  ];
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-border px-4 py-3">
      <DemoTag />
      <span className="text-xs text-muted-foreground">
        {t("View the flow as", "Voir le parcours en tant que")}
      </span>
      <div
        role="radiogroup"
        aria-label={t("Demo perspective", "Perspective de démonstration")}
        className="inline-flex rounded-xl bg-muted p-1"
      >
        {opts.map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={value === o.v}
            onClick={() => onChange(o.v)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              value === o.v ? "bg-card text-foreground shadow-card" : "text-muted-foreground",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function EscrowHeadline({ c }: { c: Contract }) {
  if (LOCKED_STATUSES.includes(c.status)) {
    return c.status === "DISPUTED" ? (
      <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-danger-text">
        <Lock className="size-4" aria-hidden="true" />{" "}
        {t("Funds frozen in escrow", "Fonds gelés dans l'escrow")}
      </p>
    ) : (
      <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-success-text">
        <Lock className="size-4" aria-hidden="true" />{" "}
        {t("Funds secured in escrow", "Fonds sécurisés dans l'escrow")}
      </p>
    );
  }
  if (c.status === "RELEASED")
    return (
      <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-success-text">
        <Check className="size-4" aria-hidden="true" />{" "}
        {t("Funds released to beneficiary", "Fonds libérés au bénéficiaire")}
      </p>
    );
  if (c.status === "REFUNDED")
    return (
      <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
        {t("Funds refunded to depositor", "Fonds remboursés au déposant")}
      </p>
    );
  return (
    <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
      <FileText className="size-4" aria-hidden="true" />{" "}
      {t("Planned amount — no funds locked", "Montant prévu — aucun fonds verrouillé")}
    </p>
  );
}

function statusExplanation(c: Contract): string {
  switch (c.status) {
    case "DRAFT":
      return t(
        "Draft in progress. Terms can still be changed before sending to the counterparty.",
        "Brouillon en préparation. Les conditions peuvent encore être modifiées avant l'envoi à la contrepartie.",
      );
    case "PENDING_ACCEPTANCE":
      return t(
        "Awaiting acceptance. Each party must accept the same version before any deposit.",
        "En attente d'acceptation. Chaque partie doit accepter la même version avant tout dépôt.",
      );
    case "ACCEPTED":
      return t(
        "Both parties accepted the same version. Next step: the buyer deposits into escrow.",
        "Les deux parties ont accepté la même version. Prochaine étape : le dépôt de l'acheteur dans l'escrow.",
      );
    case "FUNDED":
    case "IN_PROGRESS":
      return t(
        "Releasable only once, strictly under the contract rules or an authorized arbitration decision.",
        "Libérables une seule fois, uniquement selon les règles du contrat ou une décision d'arbitrage autorisée.",
      );
    case "DELIVERED":
      return t(
        `The seller submitted the delivery. The buyer has ${c.reviewDays} days to confirm receipt or open a dispute.`,
        `Le vendeur a soumis la livraison. L'acheteur dispose de ${c.reviewDays} jours pour confirmer la réception ou ouvrir un litige.`,
      );
    case "DISPUTED":
      return t(
        "Neither party can move the funds alone. They stay frozen until the designated arbitrator decides.",
        "Aucune partie ne peut déplacer seule les fonds. Ils restent gelés jusqu'à la décision de l'arbitre désigné.",
      );
    case "RELEASED":
      return t(
        "Contract closed. Funds were released to the beneficiary; no further movement is possible.",
        "Contrat clôturé. Les fonds ont été libérés au bénéficiaire ; aucun nouveau mouvement n'est possible.",
      );
    case "REFUNDED":
      return t(
        "Contract closed. Funds were returned to the depositor.",
        "Contrat clôturé. Les fonds ont été retournés au déposant.",
      );
    case "CANCELLED":
      return t(
        "Contract cancelled before funding. No funds were committed.",
        "Contrat annulé avant financement. Aucun fonds n'a été engagé.",
      );
    case "EXPIRED":
      return t(
        "Contract expired under its terms. No arbitrary movement of funds.",
        "Contrat expiré selon ses conditions. Aucun mouvement arbitraire des fonds.",
      );
  }
}

function PartyMini({ label, address }: { label: string; address: string }) {
  return (
    <div className="rounded-xl bg-muted px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="font-mono text-xs font-semibold">{shortAddress(address)}</p>
    </div>
  );
}

function ActionBar({
  c,
  who,
  actions,
  pending,
  onOpen,
  onRun,
}: {
  c: Contract;
  who: Perspective;
  actions: ContractAction[];
  pending: ContractAction | null;
  onOpen: (d: DialogKind) => void;
  onRun: (a: ContractAction, s: string) => void;
}) {
  const spin = (a: ContractAction) => (pending === a ? <Loader2 className="animate-spin" /> : null);
  const buttons: React.ReactNode[] = [];
  if (actions.includes("SEND_FOR_ACCEPTANCE"))
    buttons.push(
      <Button
        key="send"
        onClick={() =>
          onRun(
            "SEND_FOR_ACCEPTANCE",
            t("Contract sent for acceptance.", "Contrat envoyé pour acceptation."),
          )
        }
        disabled={!!pending}
      >
        {spin("SEND_FOR_ACCEPTANCE") ?? <Send />}{" "}
        {t("Send for acceptance", "Envoyer pour acceptation")}
      </Button>,
    );
  if (actions.includes("ACCEPT"))
    buttons.push(
      <Button key="acc" onClick={() => onOpen("accept")}>
        <FileCheck2 />{" "}
        {t(`Review and accept v${c.version}`, `Examiner et accepter la v${c.version}`)}
      </Button>,
    );
  if (actions.includes("FUND"))
    buttons.push(
      <Button key="fund" onClick={() => onOpen("fund")}>
        <ShieldCheck /> {t("Secure the funds", "Sécuriser les fonds")}
      </Button>,
    );
  if (actions.includes("START"))
    buttons.push(
      <Button
        key="start"
        variant="outline"
        onClick={() => onRun("START", t("Execution started.", "Exécution démarrée."))}
        disabled={!!pending}
      >
        {spin("START") ?? <Play />} {t("Start execution", "Démarrer l'exécution")}
      </Button>,
    );
  if (actions.includes("SUBMIT_DELIVERY"))
    buttons.push(
      <Button key="deliv" onClick={() => onOpen("delivery")}>
        <Upload /> {t("Submit delivery", "Soumettre la livraison")}
      </Button>,
    );
  if (actions.includes("CONFIRM_COMPLETION"))
    buttons.push(
      <Button key="conf" onClick={() => onOpen("release")}>
        <Check /> {t("Confirm receipt", "Confirmer la réception")}
      </Button>,
    );
  if (actions.includes("OPEN_DISPUTE"))
    buttons.push(
      <Button key="disp" variant="warning" onClick={() => onOpen("dispute")}>
        <AlertTriangle /> {t("Open a dispute", "Ouvrir un litige")}
      </Button>,
    );
  if (actions.includes("ADD_EVIDENCE") && c.dispute)
    buttons.push(
      <Link
        key="ev"
        to="/litiges/$disputeId"
        params={{ disputeId: c.dispute.id }}
        className={buttonVariants()}
      >
        <Upload /> {t("Add evidence", "Ajouter une preuve")}
      </Link>,
    );
  if (actions.includes("DECIDE") && c.dispute)
    buttons.push(
      <Link
        key="dec"
        to="/litiges/$disputeId"
        params={{ disputeId: c.dispute.id }}
        className={buttonVariants()}
      >
        <Gavel /> {t("Issue decision", "Rendre la décision")}
      </Link>,
    );
  if (actions.includes("CANCEL"))
    buttons.push(
      <Button
        key="cancel"
        variant="ghost"
        onClick={() => onRun("CANCEL", t("Contract cancelled.", "Contrat annulé."))}
        disabled={!!pending}
      >
        {spin("CANCEL") ?? <X />} {t("Cancel contract", "Annuler le contrat")}
      </Button>,
    );

  const waiting = waitingMessage(c, who);
  return (
    <div className="mt-5">
      {buttons.length > 0 ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap [&>*]:w-full sm:[&>*]:w-auto">
          {buttons}
        </div>
      ) : null}
      {waiting ? (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-muted px-3 py-2.5 text-xs text-muted-foreground">
          <Clock className="size-4 shrink-0" aria-hidden="true" /> {waiting}
        </p>
      ) : null}
    </div>
  );
}

function waitingMessage(c: Contract, who: Perspective): string | null {
  if (CLOSED_STATUSES.includes(c.status)) return null;
  const other = who === "buyer" ? c.seller.displayName : c.buyer.displayName;
  switch (c.status) {
    case "PENDING_ACCEPTANCE":
      if (
        who !== "arbitrator" &&
        hasAccepted(c, who === "buyer" ? c.buyer.walletAddress : c.seller.walletAddress)
      )
        return t(
          `You accepted v${c.version}. Waiting for ${other}.`,
          `Vous avez accepté la v${c.version}. En attente de ${other}.`,
        );
      return null;
    case "ACCEPTED":
      return who === "seller"
        ? t(
            `Waiting for ${c.buyer.displayName}'s deposit.`,
            `En attente du dépôt de ${c.buyer.displayName}.`,
          )
        : null;
    case "FUNDED":
    case "IN_PROGRESS":
      return who === "buyer"
        ? t(
            `Waiting for ${c.seller.displayName}'s delivery.`,
            `En attente de la livraison de ${c.seller.displayName}.`,
          )
        : null;
    case "DELIVERED":
      return who === "seller"
        ? t(
            `Waiting for ${c.buyer.displayName}'s review (${c.reviewDays} days).`,
            `En attente de la revue de ${c.buyer.displayName} (${c.reviewDays} jours).`,
          )
        : null;
    case "DISPUTED":
      return who === "arbitrator"
        ? null
        : t(
            `Decision from ${c.dispute?.arbitrator.displayName ?? "the arbitrator"} pending. Neither party can move the funds alone.`,
            `Décision de ${c.dispute?.arbitrator.displayName ?? "l'arbitre"} attendue. Aucune partie ne peut déplacer les fonds seule.`,
          );
    default:
      return null;
  }
}

function OnChainCard({ c }: { c: Contract }) {
  const funded = c.txSignatures.length > 0;
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[17px] font-bold tracking-tight">
          {t("On-chain verification", "Vérification on-chain")}
        </h2>
        {funded ? <DemoTag label={t("Simulated", "Simulé")} /> : null}
      </div>
      {funded ? (
        <>
          <dl className="mt-3 text-sm">
            {[
              ["Signature", c.txSignatures.at(-1) ?? "—"],
              ["Escrow PDA", c.escrowPda ?? "—"],
              ["Mint", `${c.tokenSymbol} · test SPL`],
              ["Slot", c.slot ? c.slot.toLocaleString(locale()) : "—"],
              [
                t("Expected amount", "Montant attendu"),
                c.amountMinor.replace(/\B(?=(\d{3})+(?!\d))/g, " "),
              ],
            ].map(([k, v]) => (
              <div
                key={k}
                className="flex items-center justify-between gap-3 border-b border-border py-3 last:border-0"
              >
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="truncate font-mono text-xs font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 flex items-start gap-2 rounded-xl border border-dashed border-warning-text/40 bg-warning-soft px-3 py-2.5 text-xs text-warning-text">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t(
              "Demo values. Once the API is connected, only the state verified on-chain will be shown here.",
              "Valeurs de démonstration. Une fois l'API reliée, seul l'état vérifié sur la chaîne sera affiché ici.",
            )}
          </p>
        </>
      ) : (
        <div className="mt-4 rounded-xl bg-muted p-4 text-sm text-muted-foreground">
          {t(
            "No deposit has been made yet. Network and transaction references will only appear once confirmed.",
            "Aucun dépôt n'a encore été effectué. Les références réseau et de transaction s'afficheront uniquement lorsqu'elles seront confirmées.",
          )}
        </div>
      )}
    </Card>
  );
}

function PartiesCard({ c }: { c: Contract }) {
  return (
    <Card className="p-5 sm:p-6">
      <SectionTitle>{t("Parties & terms", "Parties & conditions")}</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          {
            p: c.buyer,
            role: t("Buyer · depositor", "Acheteur · déposant"),
            tone: "primary" as const,
          },
          {
            p: c.seller,
            role: t("Seller · beneficiary", "Vendeur · bénéficiaire"),
            tone: "warm" as const,
          },
        ].map(({ p, role, tone }) => (
          <div key={role} className="rounded-2xl border border-border bg-muted/40 p-3.5">
            <div className="flex items-center gap-3">
              <Initials text={p.initials} tone={tone} />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{p.displayName}</p>
                <p className="text-xs text-muted-foreground">{role}</p>
              </div>
            </div>
            <p className="mt-2 font-mono text-[11px] text-muted-foreground">
              {shortAddress(p.walletAddress)}
            </p>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Chip icon={Calendar}>
          {t("Due", "Échéance")} {formatShortDate(c.dueAt)}
        </Chip>
        <Chip icon={Clock}>{t(`Review ${c.reviewDays} d`, `Revue ${c.reviewDays} j`)}</Chip>
        <Chip icon={Split}>
          {c.splitAllowed
            ? t("Split allowed", "Partage autorisé")
            : t("No split", "Partage non prévu")}
        </Chip>
        <Chip icon={Scale}>{t("Arbitrator appointed", "Arbitre désigné")}</Chip>
        <Chip icon={FileText}>Version {c.version}</Chip>
      </div>
      <div className="mt-5">
        <p className="text-sm font-semibold">
          {t("Acceptance criteria", "Critères d'acceptation")}
        </p>
        <ul className="mt-2 space-y-2">
          {c.acceptanceCriteria.map((k) => (
            <li key={k.id} className="flex items-start gap-2 text-sm">
              <span className="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded bg-success-soft text-success-text">
                <Check className="size-3" aria-hidden="true" />
              </span>
              {k.label}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-muted-foreground">{c.description}</p>
        <p className="mt-3 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{t("Refund:", "Remboursement :")}</span>{" "}
          {c.refundConditions}
        </p>
      </div>
    </Card>
  );
}

function Chip({ icon: Icon, children }: { icon: typeof Clock; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium">
      <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
      {children}
    </span>
  );
}

const EVENT_ICON: Record<AuditEvent["action"], typeof Clock> = {
  CREATED: FileText,
  AMENDED: FileText,
  SENT: Send,
  ACCEPTED: Check,
  FUNDED: Lock,
  STARTED: Play,
  DELIVERED: Upload,
  EVIDENCE_ADDED: Copy,
  DISPUTE_OPENED: AlertTriangle,
  RELEASED: Check,
  REFUNDED: Check,
  DECIDED: Gavel,
  CANCELLED: X,
};

function AuditCard({ events }: { events: AuditEvent[] }) {
  const sorted = [...events].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  return (
    <Card className="p-5 sm:p-6">
      <SectionTitle
        action={<span className="text-xs text-muted-foreground">{t("Immutable", "Immuable")}</span>}
      >
        {t("Audit log", "Journal d'audit")}
      </SectionTitle>
      <ol className="divide-y divide-border">
        {sorted.map((e) => {
          const Icon = EVENT_ICON[e.action];
          return (
            <li
              key={e.id}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3"
            >
              <IconTile
                icon={Icon}
                tone={
                  e.action === "DISPUTE_OPENED"
                    ? "danger"
                    : e.action === "FUNDED"
                      ? "success"
                      : "violet"
                }
                className="size-8 rounded-lg"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{e.label}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {e.actor}
                  {e.detail ? ` · ${e.detail}` : ""}
                </p>
              </div>
              <time
                dateTime={e.timestamp}
                className="text-xs whitespace-nowrap text-muted-foreground"
              >
                {formatDateTime(e.timestamp)}
              </time>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function EvidenceCard({ c }: { c: Contract }) {
  return (
    <Card className="p-5 sm:p-6">
      <SectionTitle
        action={
          <span className="text-xs text-muted-foreground">
            {c.evidence.length} {c.evidence.length > 1 ? t("items", "pièces") : t("item", "pièce")}
          </span>
        }
      >
        {t("Submitted evidence", "Preuves déposées")}
      </SectionTitle>
      <ul className="divide-y divide-border">
        {c.evidence.map((e) => (
          <li key={e.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 py-3">
            <IconTile
              icon={
                e.type === "message"
                  ? MessageSquare
                  : e.type === "report"
                    ? AlertTriangle
                    : FileText
              }
              tone={e.type === "report" ? "danger" : "neutral"}
              className="size-8 rounded-lg"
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
  );
}
