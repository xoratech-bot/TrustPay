import {
  AlertTriangle,
  Ban,
  CalendarX,
  Check,
  CheckCheck,
  Clock,
  FileText,
  Lock,
  Timer,
  Undo2,
  Upload,
  type LucideIcon,
} from "lucide-react";
import type { ContractStatus } from "@/lib/trustpay/types";
import { t } from "@/lib/i18n";

export type Tone = "neutral" | "warning" | "info" | "success" | "violet" | "danger";

export const STATUS_META: Record<ContractStatus, { label: string; icon: LucideIcon; tone: Tone }> =
  {
    DRAFT: {
      get label() {
        return t("Draft", "Brouillon");
      },
      icon: FileText,
      tone: "neutral",
    },
    PENDING_ACCEPTANCE: {
      get label() {
        return t("Awaiting acceptance", "Attente acceptation");
      },
      icon: Clock,
      tone: "warning",
    },
    ACCEPTED: {
      get label() {
        return t("Accepted", "Accepté");
      },
      icon: Check,
      tone: "info",
    },
    FUNDED: {
      get label() {
        return t("Funded", "Financé");
      },
      icon: Lock,
      tone: "success",
    },
    IN_PROGRESS: {
      get label() {
        return t("In progress", "En cours");
      },
      icon: Timer,
      tone: "info",
    },
    DELIVERED: {
      get label() {
        return t("Delivery submitted", "Livraison soumise");
      },
      icon: Upload,
      tone: "violet",
    },
    DISPUTED: {
      get label() {
        return t("In dispute", "En litige");
      },
      icon: AlertTriangle,
      tone: "danger",
    },
    RELEASED: {
      get label() {
        return t("Released", "Libéré");
      },
      icon: CheckCheck,
      tone: "success",
    },
    REFUNDED: {
      get label() {
        return t("Refunded", "Remboursé");
      },
      icon: Undo2,
      tone: "neutral",
    },
    EXPIRED: {
      get label() {
        return t("Expired", "Expiré");
      },
      icon: CalendarX,
      tone: "neutral",
    },
    CANCELLED: {
      get label() {
        return t("Cancelled", "Annulé");
      },
      icon: Ban,
      tone: "neutral",
    },
  };

export const TONE_CLASS: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground",
  warning: "bg-warning-soft text-warning-text",
  info: "bg-info-soft text-info-text",
  success: "bg-success-soft text-success-text",
  violet: "bg-violet-soft text-violet-text",
  danger: "bg-danger-soft text-danger-text",
};
