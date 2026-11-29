import { createFileRoute, Link } from "@tanstack/react-router";
import { FileText, Plus, Search } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/tp/app-shell";
import { Card, DemoTag, EmptyState } from "@/components/tp/bits";
import { ContractListItem, ContractTable } from "@/components/tp/contract-list";
import { buttonVariants } from "@/components/ui/button-variants";
import { useContracts } from "@/lib/trustpay/store";
import type { Contract } from "@/lib/trustpay/types";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

const FILTERS = [
  { key: "tous", label: () => t("All", "Tous") },
  { key: "actifs", label: () => t("Active", "Actifs") },
  { key: "attente", label: () => t("Pending", "En attente") },
  { key: "litiges", label: () => t("Disputes", "Litiges") },
  { key: "termines", label: () => t("Closed", "Terminés") },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const match: Record<FilterKey, (c: Contract) => boolean> = {
  tous: () => true,
  actifs: (c) => ["FUNDED", "IN_PROGRESS", "DELIVERED"].includes(c.status),
  attente: (c) => ["DRAFT", "PENDING_ACCEPTANCE", "ACCEPTED"].includes(c.status),
  litiges: (c) => c.status === "DISPUTED",
  termines: (c) => ["RELEASED", "REFUNDED", "EXPIRED", "CANCELLED"].includes(c.status),
};

export const Route = createFileRoute("/_app/contrats/")({
  validateSearch: (search: Record<string, unknown>): { filtre?: FilterKey } => {
    const f = search["filtre"];
    return FILTERS.some((x) => x.key === f) ? { filtre: f as FilterKey } : {};
  },
  head: () => ({
    meta: [
      { title: "Contracts — TrustPay" },
      {
        name: "description",
        content: "All your contracts: status, amount, counterparty and due date.",
      },
      { property: "og:title", content: "Contracts — TrustPay" },
      {
        property: "og:description",
        content: "All your contracts: status, amount, counterparty and due date.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ContractsPage,
});

function ContractsPage() {
  const { filtre = "tous" } = Route.useSearch();
  const contracts = useContracts();
  const [q, setQ] = useState("");
  const list = contracts
    .filter(match[filtre])
    .filter((c) =>
      q
        ? `${c.title} ${c.reference} ${c.buyer.displayName} ${c.seller.displayName}`
            .toLowerCase()
            .includes(q.toLowerCase())
        : true,
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-2">
            {contracts.length} {t("contracts", "contrats")} <DemoTag />
          </span>
        }
        title={t("Contracts", "Contrats")}
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
          role="tablist"
          aria-label={t("Filter contracts", "Filtrer les contrats")}
        >
          {FILTERS.map((f) => {
            const active = filtre === f.key;
            return (
              <Link
                key={f.key}
                to="/contrats"
                search={f.key === "tous" ? {} : { filtre: f.key }}
                role="tab"
                aria-selected={active}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors duration-200",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {f.label()}{" "}
                <span className="tabular ml-1 opacity-70">
                  {contracts.filter(match[f.key]).length}
                </span>
              </Link>
            );
          })}
        </div>
        <label className="relative sm:w-72">
          <span className="sr-only">{t("Search", "Rechercher")}</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            type="search"
            placeholder={t("Title, reference, counterparty", "Titre, référence, contrepartie")}
            className="h-11 w-full rounded-xl border border-border bg-card pr-3 pl-9 text-sm placeholder:text-muted-foreground"
          />
        </label>
      </div>

      {list.length === 0 ? (
        <Card>
          <EmptyState
            icon={FileText}
            title={t("No contracts here", "Aucun contrat ici")}
            text={
              q
                ? t(
                    "No contract matches your search.",
                    "Aucun contrat ne correspond à votre recherche.",
                  )
                : t(
                    "Create a contract to formalize an agreement and secure the funds.",
                    "Créez un contrat pour formaliser un engagement et sécuriser les fonds.",
                  )
            }
            action={
              <Link to="/contrats/nouveau" className={buttonVariants()}>
                <Plus /> {t("Create a contract", "Créer un contrat")}
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <div className="flex flex-col gap-3 lg:hidden">
            {list.map((c) => (
              <ContractListItem key={c.id} c={c} />
            ))}
          </div>
          <Card className="hidden lg:block">
            <ContractTable contracts={list} />
          </Card>
        </>
      )}
    </div>
  );
}
