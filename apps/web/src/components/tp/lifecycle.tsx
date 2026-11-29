import { AlertTriangle, Check, Send, Undo2 } from "lucide-react";
import type { Contract, ContractStatus } from "@/lib/trustpay/types";
import { formatShortDate } from "@/lib/trustpay/format";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

const getSteps = () => [
  t("Draft", "Brouillon"),
  t("Accepted", "Accepté"),
  t("Funded", "Financé"),
  t("In progress", "En cours"),
  t("Delivered", "Livré"),
  t("Released", "Libéré"),
];
const INDEX: Partial<Record<ContractStatus, number>> = {
  DRAFT: 0,
  PENDING_ACCEPTANCE: 1,
  ACCEPTED: 2,
  FUNDED: 3,
  IN_PROGRESS: 3,
  DELIVERED: 4,
  RELEASED: 6,
};

/** Index of the current (not yet completed) step; steps before it are done. */
function progress(c: Contract): { current: number; end?: "dispute" | "refund" | "cancel" } {
  if (c.status === "DISPUTED")
    return { current: c.events.some((e) => e.action === "DELIVERED") ? 4 : 3, end: "dispute" };
  if (c.status === "REFUNDED") return { current: 5, end: "refund" };
  if (c.status === "CANCELLED" || c.status === "EXPIRED") return { current: 1, end: "cancel" };
  return { current: INDEX[c.status] ?? 0 };
}

export function LifecycleStepper({ contract }: { contract: Contract }) {
  const { current, end } = progress(contract);
  const labels = getSteps();
  if (end === "dispute") labels[current] = t("In dispute", "En litige");
  if (end === "refund") labels[5] = t("Refunded", "Remboursé");
  return (
    <ol className="flex items-start" aria-label={t("Contract steps", "Étapes du contrat")}>
      {labels.map((l, i) => {
        const done = i < current || (i === current && end === "refund");
        const isCurrent = i === current && !done;
        return (
          <li
            key={l + i}
            className="relative flex flex-1 flex-col items-center gap-2 text-center"
            aria-current={isCurrent ? "step" : undefined}
          >
            {i > 0 ? (
              <span
                className={cn(
                  "absolute top-4 right-1/2 h-0.5 w-full -translate-y-1/2",
                  i <= current ? "bg-success" : "bg-border",
                )}
                aria-hidden="true"
              />
            ) : null}
            <span
              className={cn(
                "relative z-10 inline-flex size-8 items-center justify-center rounded-full border-2 text-xs font-bold",
                done && "border-success bg-success text-secondary-foreground",
                isCurrent &&
                  end === "dispute" &&
                  "border-danger-text bg-danger-soft text-danger-text",
                isCurrent &&
                  end !== "dispute" &&
                  "border-primary bg-card text-primary ring-4 ring-primary/15",
                !done && !isCurrent && "border-border bg-card text-muted-foreground",
              )}
            >
              {done ? (
                <Check className="size-4" aria-hidden="true" />
              ) : isCurrent && end === "dispute" ? (
                <AlertTriangle className="size-4" aria-hidden="true" />
              ) : isCurrent ? (
                <span className="size-2.5 rounded-full bg-primary" />
              ) : (
                i + 1
              )}
            </span>
            <span
              className={cn(
                "text-xs font-semibold",
                isCurrent ? "text-foreground" : done ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {l}
            </span>
            <span className="sr-only">
              {done
                ? t("completed", "terminé")
                : isCurrent
                  ? t("current step", "étape en cours")
                  : t("upcoming", "à venir")}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Mobile vertical "Cycle de vie" timeline, mirroring the mockup. */
export function LifecycleTimeline({ contract: c }: { contract: Contract }) {
  const find = (a: string) => c.events.filter((e) => e.action === a).at(-1);
  const created = find("CREATED");
  const accepted = c.events
    .filter((e) => e.action === "ACCEPTED")
    .find((e) => e.label.includes("both parties") || e.label.includes("deux parties"));
  const funded = find("FUNDED");
  const delivered = find("DELIVERED");
  const released = find("RELEASED") ?? find("DECIDED");
  const dispute = find("DISPUTE_OPENED");
  const items: {
    label: string;
    meta?: string | undefined;
    state: "done" | "current" | "todo" | "alert";
    icon?: typeof Send;
  }[] = [
    {
      label: t("Contract created", "Contrat créé"),
      meta: created
        ? `${formatShortDate(created.timestamp)} · ${t("by", "par")} ${created.actor}`
        : undefined,
      state: created ? "done" : "todo",
    },
    {
      label: t(
        `Version ${c.version} accepted by both parties`,
        `Version ${c.version} acceptée par les deux parties`,
      ),
      meta: accepted
        ? `${formatShortDate(accepted.timestamp)} · ${accepted.detail ?? ""}`
        : t("Pending", "En attente"),
      state: accepted ? "done" : c.status === "PENDING_ACCEPTANCE" ? "current" : "todo",
    },
    {
      label: t("Funds locked in escrow", "Fonds verrouillés dans l'escrow"),
      meta: funded
        ? `${formatShortDate(funded.timestamp)} · ${funded.detail ?? ""}`
        : c.status === "ACCEPTED"
          ? t("Awaiting buyer deposit", "Dépôt attendu de l'acheteur")
          : undefined,
      state: funded ? "done" : c.status === "ACCEPTED" ? "current" : "todo",
    },
    {
      label:
        c.status === "DELIVERED"
          ? t("Delivery submitted — awaiting review", "Livraison soumise — en attente de revue")
          : t("Delivery submitted", "Livraison soumise"),
      meta: delivered
        ? t(
            `Review within ${c.reviewDays} days · ${c.evidence.filter((e) => e.submittedBy === "seller").length} evidence item(s) attached`,
            `Revue sous ${c.reviewDays} jours · ${c.evidence.filter((e) => e.submittedBy === "seller").length} preuve(s) jointe(s)`,
          )
        : ["FUNDED", "IN_PROGRESS"].includes(c.status)
          ? t("Execution in progress", "Exécution en cours")
          : undefined,
      state:
        c.status === "DELIVERED"
          ? "current"
          : delivered
            ? "done"
            : ["FUNDED", "IN_PROGRESS"].includes(c.status)
              ? "current"
              : "todo",
      icon: Send,
    },
  ];
  if (dispute)
    items.push({
      label: t("Dispute opened — funds frozen", "Litige ouvert — fonds gelés"),
      meta: `${formatShortDate(dispute.timestamp)} · ${dispute.detail ?? ""}`,
      state: c.status === "DISPUTED" ? "alert" : "done",
    });
  items.push({
    label:
      c.status === "REFUNDED"
        ? t("Refund to depositor", "Remboursement au déposant")
        : t("Release to beneficiary", "Libération au bénéficiaire"),
    meta: released ? formatShortDate(released.timestamp) : undefined,
    state: released ? "done" : "todo",
    icon: c.status === "REFUNDED" ? Undo2 : Send,
  });

  return (
    <ol className="relative space-y-4">
      {items.map((it, i) => (
        <li key={i} className="relative flex gap-3">
          {i < items.length - 1 ? (
            <span
              className={cn(
                "absolute top-7 left-[11px] h-[calc(100%-4px)] w-0.5",
                it.state === "done" ? "bg-success" : "bg-border",
              )}
              aria-hidden="true"
            />
          ) : null}
          <span
            className={cn(
              "relative z-10 mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full",
              it.state === "done" && "bg-success text-secondary-foreground",
              it.state === "current" &&
                "border-2 border-primary bg-card text-primary ring-4 ring-primary/15",
              it.state === "alert" && "bg-danger-soft text-danger-text",
              it.state === "todo" && "border border-border bg-card text-muted-foreground",
            )}
            aria-hidden="true"
          >
            {it.state === "done" ? (
              <Check className="size-3.5" />
            ) : it.state === "alert" ? (
              <AlertTriangle className="size-3.5" />
            ) : it.icon ? (
              <it.icon className="size-3" />
            ) : (
              <span className="size-1.5 rounded-full bg-current" />
            )}
          </span>
          <div className="min-w-0">
            <p
              className={cn(
                "text-sm font-semibold",
                it.state === "todo" && "text-muted-foreground",
              )}
            >
              {it.label}
            </p>
            {it.meta ? (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{it.meta}</p>
            ) : null}
            <span className="sr-only">
              {it.state === "done"
                ? t("completed", "terminé")
                : it.state === "current"
                  ? t("in progress", "en cours")
                  : it.state === "alert"
                    ? t("alert", "alerte")
                    : t("upcoming", "à venir")}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
