import type { LucideIcon } from "lucide-react";
import { type Tone, STATUS_META, TONE_CLASS } from "./status-meta";
import type { ContractStatus } from "@/lib/trustpay/types";
import { cn } from "@/lib/utils";

/** Status is always label + color + icon — never color alone. */
export function StatusBadge({ status, className }: { status: ContractStatus; className?: string }) {
  const m = STATUS_META[status];
  const Icon = m.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap",
        TONE_CLASS[m.tone],
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {m.label}
    </span>
  );
}

export function Pill({
  tone = "neutral",
  icon: Icon,
  children,
  className,
}: {
  tone?: Tone;
  icon?: LucideIcon;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap",
        TONE_CLASS[tone],
        className,
      )}
    >
      {Icon ? <Icon className="size-3.5" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
