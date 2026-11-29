import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Check,
  FileSignature,
  FileText,
  History,
  LayoutGrid,
  Lock,
  Scale,
  Send,
  ShieldCheck,
  Upload,
  User,
  Plus,
  Eye,
  Boxes,
} from "lucide-react";
import { Logo } from "@/components/tp/logo";
import { ThemeSwitch, ThemeToggleButton } from "@/components/tp/theme-switch";
import { LanguageToggleButton } from "@/components/tp/language-switch";
import { IconTile } from "@/components/tp/bits";
import { buttonVariants } from "@/components/ui/button-variants";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      {
        title: t(
          "TrustPay — Formalize. Secure. Govern.",
          "TrustPay — Formaliser. Sécuriser. Encadrer.",
        ),
      },
      {
        name: "description",
        content: t(
          "Readable contracts, funds locked in escrow on Solana, and a verifiable way to resolve disputes.",
          "Des contrats lisibles, des fonds verrouillés en escrow sur Solana et une résolution des litiges vérifiable.",
        ),
      },
      {
        property: "og:title",
        content: t(
          "TrustPay — Formalize. Secure. Govern.",
          "TrustPay — Formaliser. Sécuriser. Encadrer.",
        ),
      },
      {
        property: "og:description",
        content: t(
          "Readable contracts, funds locked in escrow on Solana, and a verifiable way to resolve disputes.",
          "Des contrats lisibles, des fonds verrouillés en escrow sur Solana et une résolution des litiges vérifiable.",
        ),
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <div className="min-h-dvh overflow-x-hidden">
      <div className="tp-ambient" aria-hidden="true" />
      <header className="glass-strong sticky top-3 z-30 mx-3 rounded-2xl sm:mx-auto sm:max-w-6xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Logo />
          <nav
            className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex"
            aria-label={t("Sections", "Sections")}
          >
            <a href="#probleme" className="hover:text-foreground">
              {t("The problem", "Le problème")}
            </a>
            <a href="#fonctionnement" className="hover:text-foreground">
              {t("How it works", "Fonctionnement")}
            </a>
            <a href="#transparence" className="hover:text-foreground">
              {t("Transparency", "Transparence")}
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <LanguageToggleButton />
            <ThemeToggleButton />
            <Link
              to="/tableau-de-bord"
              className={buttonVariants({ size: "sm", className: "h-10 px-4" })}
            >
              {t("Open the app", "Ouvrir l'app")}
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-12 pb-16 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20 lg:pb-24">
          <div className="animate-rise">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
              {t(
                "Conditional contracts & payments · Solana",
                "Contrats & paiements conditionnels · Solana",
              )}
            </p>
            <h1 className="mt-4 text-5xl leading-[1.02] font-extrabold tracking-tight sm:text-6xl lg:text-7xl">
              {t("Formalize.", "Formaliser.")}
              <br />
              {t("Secure.", "Sécuriser.")}
              <br />
              <span className="text-gradient">{t("Govern.", "Encadrer.")}</span>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted-foreground">
              {t(
                "Readable contracts, funds locked in escrow on Solana, and a verifiable way to resolve disputes. Neither party has to perform before the other.",
                "Des contrats lisibles, des fonds verrouillés en escrow sur Solana et une résolution des litiges vérifiable. Personne n'a à exécuter son engagement avant l'autre.",
              )}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to="/workspace" className={buttonVariants({ size: "lg" })}>
                <Plus /> {t("Open live workspace", "Ouvrir l’espace connecté")}
              </Link>
              <Link
                to="/tableau-de-bord"
                className={buttonVariants({ size: "lg", variant: "outline" })}
              >
                {t("View the demo", "Voir la démonstration")} <ArrowRight />
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-2">
              {[
                { icon: Eye, t: t("Light & dark", "Clair & sombre") },
                { icon: Boxes, t: "Solana Devnet" },
                {
                  icon: ShieldCheck,
                  t: t("No private keys collected", "Aucune clé privée collectée"),
                },
              ].map((b) => (
                <span
                  key={b.t}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground"
                >
                  <b.icon className="size-3.5" aria-hidden="true" /> {b.t}
                </span>
              ))}
            </div>
          </div>
          <PhonePreview />
        </section>

        {/* Problem */}
        <section id="probleme">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
              {t("The problem", "Le problème")}
            </p>
            <h2 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">
              {t(
                "The risk is not the payment. It is the uncertainty.",
                "Le risque n'est pas le paiement. C'est l'incertitude.",
              )}
            </h2>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {[
                {
                  icon: User,
                  t: t("The buyer", "L'acheteur"),
                  d: t(
                    "fears paying without receiving what was agreed.",
                    "craint de payer sans recevoir ce qui était convenu.",
                  ),
                },
                {
                  icon: FileText,
                  t: t("The seller", "Le vendeur"),
                  d: t(
                    "fears delivering or working without being paid.",
                    "craint de livrer ou de travailler sans être payé.",
                  ),
                },
                {
                  icon: LayoutGrid,
                  t: t("The business", "L'entreprise"),
                  d: t(
                    "needs deadlines, deliverables and services spelled out.",
                    "a besoin d'encadrer délais, livrables et prestations.",
                  ),
                },
              ].map((x) => (
                <div key={x.t} className="surface lift rounded-3xl p-6">
                  <IconTile icon={x.icon} />
                  <p className="mt-4 font-semibold">{x.t}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{x.d}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="fonctionnement" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
            {t("How it works", "Fonctionnement")}
          </p>
          <h2 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">
            {t(
              "Three steps, rules known in advance.",
              "Trois étapes, des règles connues d'avance.",
            )}
          </h2>
          <ol className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              {
                n: "01",
                icon: FileSignature,
                t: t("Formalize", "Formaliser"),
                d: t(
                  "Both parties accept the same version of the contract: amount, due date, acceptance criteria and dispute rule.",
                  "Les deux parties acceptent la même version du contrat : montant, échéance, critères d'acceptation et règle de litige.",
                ),
              },
              {
                n: "02",
                icon: Lock,
                t: t("Secure", "Sécuriser"),
                d: t(
                  "The buyer deposits the token into the Solana program escrow. Neither party can move the funds alone.",
                  "L'acheteur dépose le token dans l'escrow du programme Solana. Aucune partie ne peut déplacer seule les fonds.",
                ),
              },
              {
                n: "03",
                icon: Scale,
                t: t("Govern", "Encadrer"),
                d: t(
                  "Delivery confirmed: the funds are released once. Disagreement: they stay frozen until the designated arbitrator decides.",
                  "Livraison confirmée : les fonds sont libérés une seule fois. Désaccord : ils restent gelés jusqu'à la décision de l'arbitre désigné.",
                ),
              },
            ].map((s) => (
              <li key={s.n} className="surface lift relative rounded-3xl p-6">
                <span className="tabular absolute top-6 right-6 text-sm font-bold text-muted-foreground/60">
                  {s.n}
                </span>
                <IconTile icon={s.icon} tone={s.n === "03" ? "success" : "primary"} />
                <p className="mt-4 text-lg font-semibold">{s.t}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{s.d}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Honesty */}
        <section id="transparence" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="surface rounded-3xl p-7">
              <h2 className="text-xl font-bold">{t("What the MVP does", "Ce que fait le MVP")}</h2>
              <ul className="mt-4 space-y-2.5 text-sm">
                {[
                  t(
                    "Create API drafts and accept versioned terms with wallet signatures",
                    "Créer des brouillons API et accepter les versions avec une signature wallet",
                  ),
                  t(
                    "Request Devnet funding parameters and verify an already-submitted transaction",
                    "Demander les paramètres de financement Devnet et vérifier une transaction déjà soumise",
                  ),
                  t(
                    "Record delivery evidence, dispute records, and arbitration decisions through the API",
                    "Enregistrer via l’API les preuves de livraison, litiges et décisions d’arbitrage",
                  ),
                  t(
                    "Inspect API contract events and evidence",
                    "Consulter les événements API et les preuves des contrats",
                  ),
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Check
                      className="mt-0.5 size-4 shrink-0 text-success-text"
                      aria-hidden="true"
                    />{" "}
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-3xl border border-dashed border-border p-7">
              <h2 className="text-xl font-bold">
                {t("What it does not claim to do", "Ce qu'il ne prétend pas faire")}
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                {t(
                  "This frontend does not yet build or submit Solana transactions. Deposits, delivery, receipt confirmation, dispute execution, arbitration execution, release, and individual allocation claims require signed on-chain transactions that are not created here. API records and intents are not proof of on-chain state or fund movement. The API is Devnet-only; the test token is not USDT.",
                  "Ce frontend ne construit ni ne soumet encore de transactions Solana. Dépôts, livraisons, confirmations de réception, exécution des litiges et décisions, libérations et claims individuels exigent des transactions signées qui ne sont pas créées ici. Les enregistrements et intentions API ne prouvent ni l’état on-chain ni le mouvement des fonds. L’API est limitée à Devnet ; le token de test n’est pas de l’USDT.",
                )}
              </p>
            </div>
          </div>

          <div className="mt-10 overflow-hidden rounded-3xl bg-gradient-primary p-8 text-primary-foreground shadow-primary sm:p-12">
            <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
              <div>
                <h2 className="text-3xl font-bold tracking-tight">
                  {t("Your commitments, under control.", "Vos engagements, sous contrôle.")}
                </h2>
                <p className="mt-2 opacity-90">
                  {t(
                    "Manage API-backed contract records and review exactly which on-chain steps remain unavailable.",
                    "Gérez les contrats via l’API et vérifiez précisément les étapes on-chain non disponibles.",
                  )}
                </p>
              </div>
              <Link
                to="/workspace"
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-card px-6 text-[15px] font-semibold text-foreground hover:bg-muted"
              >
                {t("Open live workspace", "Ouvrir l’espace connecté")}{" "}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:px-6">
          <p>MAURA · TrustPay · Dev3pack Global Hackathon 2026 · Lomé</p>
          <ThemeSwitch />
        </div>
      </footer>
    </div>
  );
}

/** Static, illustrative miniature of the mobile home screen (not live data). */
function PhonePreview() {
  return (
    <div className="relative mx-auto w-full max-w-[340px]" aria-hidden="true">
      <div className="absolute -inset-10 -z-10 rounded-full bg-primary/15 blur-3xl" />
      <div className="rounded-[44px] border border-border bg-card p-3 shadow-elevated">
        <div className="overflow-hidden rounded-[34px] bg-background">
          <div className="flex items-center justify-between px-6 pt-4 text-[11px] font-semibold">
            <span>9:41</span>
            <span className="h-5 w-20 rounded-full bg-foreground" />
            <span>Devnet</span>
          </div>
          <div className="px-4 pt-4 pb-5">
            <div className="flex items-center justify-between">
              <Logo className="scale-90 origin-left" />
              <span className="inline-flex size-8 items-center justify-center rounded-full bg-gradient-primary text-[10px] font-bold text-primary-foreground">
                AK
              </span>
            </div>
            <p className="mt-4 text-[11px] text-muted-foreground">
              {t("Hello Ama,", "Bonjour Ama,")}
            </p>
            <p className="text-lg leading-tight font-bold">
              {t("Your commitments,", "Vos engagements,")}
              <br />
              {t("under control.", "sous contrôle.")}
            </p>
            <div className="glass mt-4 rounded-2xl p-4 shadow-card">
              <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Lock className="size-3" />{" "}
                  {t("Funds locked in escrow", "Fonds verrouillés en escrow")}
                </span>
                <span className="rounded-full bg-warning-soft px-2 py-0.5 font-semibold text-warning-text">
                  Devnet
                </span>
              </div>
              <p className="tabular mt-2 text-2xl font-bold">
                {t("8,580", "8 580")}
                <span className="text-base opacity-60">{t(".00", ",00")}</span>{" "}
                <span className="text-[10px] opacity-60">TPT</span>
              </p>
              <p className="text-[10px] font-semibold text-success-text">
                {t("Illustrative example", "Exemple illustratif")}
              </p>
              <svg viewBox="0 0 200 40" className="mt-2 h-10 w-full">
                <path
                  d="M0 34 L20 30 L40 32 L60 24 L80 26 L100 18 L120 20 L140 12 L160 14 L180 8 L200 4"
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth="2"
                />
              </svg>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2">
              {[
                { i: Send, t: "primary" as const },
                { i: Upload, t: "violet" as const },
                { i: Scale, t: "danger" as const },
                { i: History, t: "success" as const },
              ].map((x, k) => (
                <div key={k} className="surface flex items-center justify-center rounded-xl py-2.5">
                  <IconTile icon={x.i} tone={x.t} className="size-8 rounded-lg" />
                </div>
              ))}
            </div>
            <div className="surface mt-3 flex items-center gap-2.5 rounded-xl p-2.5">
              <IconTile icon={LayoutGrid} tone="success" className="size-8 rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11px] font-semibold">
                  {t("E-commerce website — Development", "Site e-commerce — Développement")}
                </p>
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-success-soft px-1.5 py-0.5 text-[9px] font-semibold text-success-text">
                  <Lock className="size-2.5" /> {t("Funded", "Financé")}
                </span>
              </div>
              <span className="tabular text-[11px] font-bold">{t("4,250.00", "4 250,00")}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
