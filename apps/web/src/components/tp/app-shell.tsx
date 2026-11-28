import { Link, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  Bell,
  FileText,
  History,
  LayoutGrid,
  Lock,
  Plus,
  Scale,
  Search,
  Settings,
  User,
  Wallet,
} from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "./logo";
import { ThemeToggleButton } from "./theme-switch";
import { LanguageToggleButton } from "./language-switch";
import { t } from "@/lib/i18n";
import { Initials } from "./bits";
import { useWallet } from "@/lib/wallet";
import { shortAddress } from "@/lib/trustpay/format";
import { ME } from "@/lib/trustpay/mock-data";
import { cn } from "@/lib/utils";

const getSpace = () =>
  [
    { to: "/workspace", label: t("Live workspace", "Espace connecté"), icon: Activity },
    {
      to: "/tableau-de-bord",
      label: t("Dashboard preview", "Aperçu du tableau de bord"),
      icon: LayoutGrid,
    },
    { to: "/contrats", label: t("Contract preview", "Aperçu des contrats"), icon: FileText },
    { to: "/escrows", label: t("Escrow preview", "Aperçu des escrows"), icon: Lock },
    { to: "/litiges", label: t("Dispute preview", "Aperçu des litiges"), icon: Scale },
    { to: "/historique", label: t("History preview", "Aperçu de l’historique"), icon: History },
  ] as const;
const getAccount = () =>
  [
    { to: "/wallet", label: "Wallet", icon: Wallet },
    { to: "/parametres", label: t("Settings", "Paramètres"), icon: Settings },
  ] as const;

function NavItem({ to, label, icon: Icon }: { to: string; label: string; icon: typeof Lock }) {
  return (
    <Link
      to={to}
      className="relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors duration-200 hover:bg-muted/70 hover:text-foreground"
      activeProps={{
        className:
          "!bg-primary-soft !text-primary font-semibold before:absolute before:top-2 before:bottom-2 before:-left-4 before:w-1 before:rounded-r-full before:bg-primary",
      }}
      activeOptions={{ exact: false }}
    >
      <Icon className="size-[18px]" aria-hidden="true" />
      {label}
    </Link>
  );
}

export function WalletChip() {
  const w = useWallet();
  if (w.status !== "connected" || !w.address) {
    return (
      <Link
        to="/connexion"
        className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-semibold text-primary hover:bg-muted"
      >
        <Wallet className="size-4" aria-hidden="true" />
        {t("Connect", "Connecter")}
      </Link>
    );
  }
  return (
    <Link
      to="/wallet"
      className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-semibold hover:bg-muted"
      aria-label={t("Connected wallet", "Wallet connecté")}
    >
      <span className="size-4 rounded-md bg-gradient-primary" aria-hidden="true" />
      <span className="font-mono text-xs">{shortAddress(w.address)}</span>
    </Link>
  );
}

function Sidebar() {
  return (
    <aside className="glass-strong sticky top-3 m-3 hidden h-[calc(100dvh-1.5rem)] w-64 shrink-0 flex-col rounded-3xl px-4 py-6 lg:flex">
      <Link to="/" className="px-2" aria-label={t("TrustPay — home", "TrustPay — accueil")}>
        <Logo />
      </Link>
      <nav
        aria-label={t("Main navigation", "Navigation principale")}
        className="mt-8 flex flex-1 flex-col"
      >
        <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {t("Workspace", "Espace")}
        </p>
        <div className="mt-2 flex flex-col gap-1">
          {getSpace().map((i) => (
            <NavItem key={i.to} {...i} />
          ))}
        </div>
        <p className="mt-6 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {t("Account", "Compte")}
        </p>
        <div className="mt-2 flex flex-col gap-1">
          {getAccount().map((i) => (
            <NavItem key={i.to} {...i} />
          ))}
        </div>
        <div className="relative mt-auto overflow-hidden rounded-2xl border border-border bg-success-soft p-4">
          <p className="text-sm font-semibold">{t("Preview screens", "Écrans de démonstration")}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {t(
              "The dashboard and legacy contract screens contain fictional data. Use Live workspace for authenticated API records; transaction construction is not yet available.",
              "Le tableau de bord et les anciens écrans de contrats contiennent des données fictives. Utilisez l’espace connecté pour les données API ; la construction des transactions n’est pas encore disponible.",
            )}
          </p>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning-text">
            <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />
            {t("Devnet active", "Devnet actif")}
          </span>
        </div>
      </nav>
    </aside>
  );
}

function DesktopTopBar() {
  return (
    <div className="hidden items-center justify-end gap-3 lg:flex">
      <label className="relative">
        <span className="sr-only">{t("Search contracts", "Rechercher un contrat")}</span>
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          type="search"
          placeholder={t("Search contracts…", "Rechercher un contrat…")}
          className="glass h-10 w-64 rounded-xl pr-3 pl-9 text-sm placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
        />
      </label>
      <button
        type="button"
        aria-label={t("Notifications", "Notifications")}
        className="inline-flex size-10 items-center justify-center rounded-xl border border-border bg-card hover:bg-muted"
      >
        <Bell className="size-[18px]" />
      </button>
      <LanguageToggleButton />
      <ThemeToggleButton />
      <WalletChip />
      <Link
        to="/workspace"
        className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-primary px-4 text-sm font-semibold text-primary-foreground shadow-primary hover:brightness-110"
      >
        <Plus className="size-4" aria-hidden="true" />
        {t("Live workspace", "Espace connecté")}
      </Link>
    </div>
  );
}

function MobileHeader() {
  return (
    <header className="glass-strong sticky top-0 z-30 rounded-b-3xl border-t-0 lg:hidden">
      <div className="flex items-center justify-between px-4 py-3">
        <Link to="/workspace" aria-label={t("Live workspace", "Espace connecté")}>
          <Logo />
        </Link>
        <div className="flex items-center gap-2">
          <LanguageToggleButton />
          <ThemeToggleButton />
          <button
            type="button"
            aria-label={t("Notifications", "Notifications")}
            className="relative inline-flex size-10 items-center justify-center rounded-xl border border-border bg-card"
          >
            <Bell className="size-[18px]" />
            <span
              className="absolute top-2 right-2.5 size-2 rounded-full bg-warning ring-2 ring-card"
              aria-hidden="true"
            />
          </button>
          <Link to="/parametres" aria-label={t("Profile", "Profil")}>
            <Initials text={ME.initials} />
          </Link>
        </div>
      </div>
    </header>
  );
}

const getBottom = () =>
  [
    { to: "/workspace", label: t("Workspace", "Espace"), icon: Activity },
    { to: "/contrats", label: t("Preview", "Aperçu"), icon: FileText },
    { to: "/litiges", label: t("Disputes", "Litiges"), icon: Scale },
    { to: "/parametres", label: t("Profile", "Profil"), icon: User },
  ] as const;

function BottomNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const BOTTOM = getBottom();
  const item = (i: (typeof BOTTOM)[number]) => {
    const active =
      pathname.startsWith(i.to) && !(i.to === "/contrats" && pathname === "/contrats/nouveau");
    return (
      <Link
        key={i.to}
        to={i.to}
        className={cn(
          "flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-semibold",
          active ? "text-primary" : "text-muted-foreground",
        )}
        aria-current={active ? "page" : undefined}
      >
        <i.icon className="size-5" aria-hidden="true" />
        {i.label}
      </Link>
    );
  };
  return (
    <nav
      aria-label={t("Mobile navigation", "Navigation mobile")}
      className="fixed inset-x-3 bottom-3 z-40 lg:hidden"
    >
      <div className="glass-strong shadow-elevated flex items-end rounded-[28px] px-2 pb-1">
        {item(BOTTOM[0])}
        {item(BOTTOM[1])}
        <Link
          to="/workspace"
          className="flex flex-1 flex-col items-center gap-1 pb-2 text-[11px] font-semibold text-primary"
          aria-label={t("Open live workspace", "Ouvrir l’espace connecté")}
        >
          <span className="-mt-6 inline-flex size-14 items-center justify-center rounded-2xl bg-gradient-primary text-primary-foreground shadow-primary ring-4 ring-background transition-transform duration-200 active:scale-95">
            <Activity className="size-6" aria-hidden="true" />
          </span>
          {t("Open", "Ouvrir")}
        </Link>
        {item(BOTTOM[2])}
        {item(BOTTOM[3])}
      </div>
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <div className="tp-ambient" aria-hidden="true" />
      <Sidebar />
      <div className="min-w-0 flex-1">
        <MobileHeader />
        <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-32 sm:px-6 lg:px-10 lg:pt-8 lg:pb-12">
          {children}
        </main>
        <BottomNav />
      </div>
    </div>
  );
}

/** Page heading row: title block on the left, desktop actions on the right. */
export function PageHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        {eyebrow ? <div className="text-sm text-muted-foreground">{eyebrow}</div> : null}
        <h1 className="mt-1 text-[26px] leading-tight font-bold sm:text-[32px]">{title}</h1>
      </div>
      {children ?? <DesktopTopBar />}
    </div>
  );
}
export { DesktopTopBar };
