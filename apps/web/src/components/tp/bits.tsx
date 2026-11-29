import { FlaskConical, type LucideIcon } from "lucide-react";
import { splitAmount } from "@/lib/trustpay/format";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

/** Marks anything simulated so it can never be mistaken for a real on-chain value. */
export function DemoTag({ className, label }: { className?: string; label?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-dashed border-warning-text/40 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warning-text",
        className,
      )}
      title={t(
        "Demo data — no real transaction",
        "Donnée de démonstration — aucune transaction réelle",
      )}
    >
      <FlaskConical className="size-3" aria-hidden="true" />
      {label ?? t("Demo", "Démo")}
    </span>
  );
}

export function NetworkBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning-text",
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />
      Solana Devnet
    </span>
  );
}

export function Amount({
  minor,
  decimals,
  symbol,
  size = "md",
  className,
}: {
  minor: string;
  decimals: number;
  symbol: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const { whole, frac } = splitAmount(minor, decimals);
  const sizes = {
    sm: ["text-sm font-semibold", "text-sm", "text-[10px]"],
    md: ["text-base font-bold", "text-base", "text-[11px]"],
    lg: ["text-3xl font-bold", "text-xl", "text-sm"],
    xl: ["text-4xl sm:text-5xl font-bold", "text-2xl sm:text-3xl", "text-base"],
  }[size];
  return (
    <span
      className={cn(
        "tabular inline-flex items-baseline tracking-tight whitespace-nowrap",
        className,
      )}
    >
      <span className={sizes[0]}>{whole}</span>
      <span
        className={cn(sizes[1], size === "lg" || size === "xl" ? "font-semibold opacity-60" : "")}
      >
        ,{frac}
      </span>
      <span className={cn("ml-1 font-semibold opacity-60", sizes[2])}>{symbol}</span>
    </span>
  );
}

export function Initials({
  text,
  tone = "primary",
  className,
}: {
  text: string;
  tone?: "primary" | "warm";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold",
        tone === "primary"
          ? "bg-gradient-primary text-primary-foreground"
          : "bg-accent text-accent-foreground",
        className,
      )}
      aria-hidden="true"
    >
      {text}
    </span>
  );
}

const TILE_TONES = {
  primary: "bg-info-soft text-info-text",
  success: "bg-success-soft text-success-text",
  warning: "bg-warning-soft text-warning-text",
  danger: "bg-danger-soft text-danger-text",
  violet: "bg-violet-soft text-violet-text",
  neutral: "bg-muted text-muted-foreground",
} as const;

export function IconTile({
  icon: Icon,
  tone = "primary",
  className,
}: {
  icon: LucideIcon;
  tone?: keyof typeof TILE_TONES;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-xl",
        TILE_TONES[tone],
        className,
      )}
      aria-hidden="true"
    >
      <Icon className="size-[18px]" />
    </span>
  );
}

export function Card({
  className,
  children,
  glass = false,
}: {
  className?: string;
  children: React.ReactNode;
  glass?: boolean;
}) {
  return (
    <div className={cn("rounded-3xl", glass ? "glass" : "surface", className)}>{children}</div>
  );
}

export function SectionTitle({
  children,
  action,
  className,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-3 flex items-center justify-between gap-3", className)}>
      <h2 className="text-[17px] font-bold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <IconTile icon={Icon} className="size-14 rounded-2xl" />
      <p className="mt-4 font-semibold">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
