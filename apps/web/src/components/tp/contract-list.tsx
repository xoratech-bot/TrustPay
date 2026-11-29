import { Link } from "@tanstack/react-router";
import {
  ChevronRight,
  FileText,
  LayoutGrid,
  Package,
  Scale,
  Languages,
  Palette,
  Server,
  Truck,
} from "lucide-react";
import type { Contract } from "@/lib/trustpay/types";
import { counterparty } from "@/lib/trustpay/store";
import { formatShortDate } from "@/lib/trustpay/format";
import { Amount, IconTile } from "./bits";
import { StatusBadge } from "./status-badge";
import { STATUS_META } from "./status-meta";
import { t } from "@/lib/i18n";

const ICONS = [LayoutGrid, FileText, Package, Languages, Palette, Server, Truck, Scale];
function contractIcon(c: Contract) {
  const n = Number(c.reference.slice(-2)) || 0;
  return ICONS[n % ICONS.length] ?? FileText;
}
const toneFor = (c: Contract) => {
  const tone = STATUS_META[c.status].tone;
  return tone === "danger"
    ? "danger"
    : tone === "success"
      ? "success"
      : tone === "violet"
        ? "violet"
        : tone === "warning"
          ? "warning"
          : "primary";
};

/** Mobile-first list item: status, amount, counterparty and date are always visible. */
export function ContractListItem({ c }: { c: Contract }) {
  return (
    <Link
      to="/contrats/$contractId"
      params={{ contractId: c.id }}
      className="surface grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl p-3.5 lift"
    >
      <IconTile icon={contractIcon(c)} tone={toneFor(c)} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{c.title}</p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {counterparty(c).displayName} · {t("due", "échéance")} {formatShortDate(c.dueAt)}
        </p>
        <StatusBadge status={c.status} className="mt-2" />
      </div>
      <div className="flex flex-col items-end gap-1">
        <Amount minor={c.amountMinor} decimals={c.tokenDecimals} symbol={c.tokenSymbol} size="sm" />
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
      </div>
    </Link>
  );
}

export function ContractTable({ contracts }: { contracts: Contract[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead>
          <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            <th className="px-5 py-3">{t("Contract", "Contrat")}</th>
            <th className="px-5 py-3">{t("Counterparty", "Contrepartie")}</th>
            <th className="px-5 py-3">{t("Amount", "Montant")}</th>
            <th className="px-5 py-3">{t("Status", "Statut")}</th>
            <th className="px-5 py-3">{t("Due date", "Échéance")}</th>
          </tr>
        </thead>
        <tbody>
          {contracts.map((c) => (
            <tr
              key={c.id}
              className="group border-b border-border last:border-0 transition-colors hover:bg-muted/50"
            >
              <td className="px-5 py-3.5">
                <Link
                  to="/contrats/$contractId"
                  params={{ contractId: c.id }}
                  className="font-semibold group-hover:text-primary"
                >
                  {c.title}
                </Link>
                <p className="font-mono text-[11px] text-muted-foreground">#{c.reference}</p>
              </td>
              <td className="px-5 py-3.5 text-muted-foreground">{counterparty(c).displayName}</td>
              <td className="px-5 py-3.5">
                <Amount
                  minor={c.amountMinor}
                  decimals={c.tokenDecimals}
                  symbol={c.tokenSymbol}
                  size="sm"
                />
              </td>
              <td className="px-5 py-3.5">
                <StatusBadge status={c.status} />
              </td>
              <td className="px-5 py-3.5 text-muted-foreground">{formatShortDate(c.dueAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
