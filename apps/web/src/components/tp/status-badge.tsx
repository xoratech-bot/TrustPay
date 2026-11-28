import {
  AlertTriangle, Ban, CalendarX, Check, CheckCheck, Clock, FileText, Lock, Timer, Undo2, Upload, type LucideIcon,
} from "lucide-react";
import type { ContractStatus } from "@/lib/trustpay/types";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

type Tone = "neutral" | "warning" | "info" | "success" | "violet" | "danger";

export const STATUS_META: Record<ContractStatus, { label: string; icon: LucideIcon; tone: Tone }> = {
  DRAFT: { get label() { return t("Draft", "Brouillon"); }, icon: FileText, tone: "neutral" },
  PENDING_ACCEPTANCE: { get label() { return t("Awaiting acceptance", "Attente acceptation"); }, icon: Clock, tone: "warning" },
  ACCEPTED: { get label() { return t("Accepted", "Accepté"); }, icon: Check, tone: "info" },
  FUNDED: { get label() { return t("Funded", "Financé"); }, icon: Lock, tone: "success" },
  IN_PROGRESS: { get label() { return t("In progress", "En cours"); }, icon: Timer, tone: "info" },
  DELIVERED: { get label() { return t("Delivery submitted", "Livraison soumise"); }, icon: Upload, tone: "violet" },
  DISPUTED: { get label() { return t("In dispute", "En litige"); }, icon: AlertTriangle, tone: "danger" },
  RELEASED: { get label() { return t("Released", "Libéré"); }, icon: CheckCheck, tone: "success" },
  REFUNDED: { get label() { return t("Refunded", "Remboursé"); }, icon: Undo2, tone: "neutral" },
  EXPIRED: { get label() { return t("Expired", "Expiré"); }, icon: CalendarX, tone: "neutral" },
  CANCELLED: { get label() { return t("Cancelled", "Annulé"); }, icon: Ban, tone: "neutral" },
};

export const TONE_CLASS: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground",
  warning: "bg-warning-soft text-warning-text",
  info: "bg-info-soft text-info-text",
  success: "bg-success-soft text-success-text",
  violet: "bg-violet-soft text-violet-text",
  danger: "bg-danger-soft text-danger-text",
};

/** Status is always label + color + icon — never color alone. */
export function StatusBadge({ status, className }: { status: ContractStatus; className?: string }) {
  const m = STATUS_META[status];
  const Icon = m.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap", TONE_CLASS[m.tone], className)}>
      <Icon className="size-3.5" aria-hidden="true" />
      {m.label}
    </span>
  );
}

export function Pill({ tone = "neutral", icon: Icon, children, className }: { tone?: Tone; icon?: LucideIcon; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap", TONE_CLASS[tone], className)}>
      {Icon ? <Icon className="size-3.5" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
