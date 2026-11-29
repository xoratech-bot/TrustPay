import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Amount, Card, DemoTag, NetworkBadge } from "@/components/tp/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { formatDate, parseAmountToMinor } from "@/lib/trustpay/format";
import { DEMO_TOKEN, ME } from "@/lib/trustpay/mock-data";
import { demoApi } from "@/lib/trustpay/store";
import type { PartyRole } from "@/lib/trustpay/types";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/_app/contrats/nouveau")({
  head: () => ({
    meta: [
      { title: "New contract — TrustPay" },
      {
        name: "description",
        content: "Create a contract in four steps: details, terms, parties and review.",
      },
      { property: "og:title", content: "New contract — TrustPay" },
      {
        property: "og:description",
        content: "Create a contract in four steps: details, terms, parties and review.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NewContract,
});

const getSteps = () => [
  t("Details", "Détails"),
  t("Terms", "Conditions"),
  t("Parties", "Parties"),
  t("Review", "Vérification"),
];
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

interface Form {
  title: string;
  description: string;
  amount: string;
  dueAt: string;
  reviewDays: string;
  criteria: { id: string; label: string; checked: boolean }[];
  splitAllowed: boolean;
  refundConditions: string;
  myRole: PartyRole;
  counterpartyName: string;
  counterpartyWallet: string;
}

const initial: Form = {
  title: "",
  description: "",
  amount: "",
  dueAt: "",
  reviewDays: "7",
  criteria: [{ id: "k1", label: "", checked: true }],
  splitAllowed: false,
  refundConditions: "",
  myRole: "seller",
  counterpartyName: "",
  counterpartyWallet: "",
};

type Errors = Partial<Record<string, string>>;

function validate(step: number, f: Form): Errors {
  const e: Errors = {};
  if (step === 0) {
    if (f.title.trim().length < 4)
      e["title"] = t(
        "Enter a title of at least 4 characters.",
        "Donnez un titre d'au moins 4 caractères.",
      );
    if (f.description.trim().length < 20)
      e["description"] = t(
        "Describe the agreement in at least 20 characters.",
        "Décrivez l'engagement en au moins 20 caractères.",
      );
  }
  if (step === 1) {
    if (!parseAmountToMinor(f.amount, DEMO_TOKEN.decimals))
      e["amount"] = t(
        "Enter a positive amount with at most 6 decimals.",
        "Saisissez un montant positif, avec 6 décimales au maximum.",
      );
    if (!f.dueAt) e["dueAt"] = t("Choose a due date.", "Choisissez une échéance.");
    else if (new Date(f.dueAt) <= new Date())
      e["dueAt"] = t("The due date must be in the future.", "L'échéance doit être dans le futur.");
    const days = Number(f.reviewDays);
    if (!Number.isInteger(days) || days < 1 || days > 60)
      e["reviewDays"] = t("Between 1 and 60 days.", "Entre 1 et 60 jours.");
    if (!f.criteria.some((k) => k.checked && k.label.trim().length > 2))
      e["criteria"] = t(
        "Add at least one verifiable acceptance criterion.",
        "Ajoutez au moins un critère d'acceptation vérifiable.",
      );
  }
  if (step === 2) {
    if (f.counterpartyName.trim().length < 2)
      e["counterpartyName"] = t(
        "Enter the counterparty name.",
        "Indiquez le nom de la contrepartie.",
      );
    if (!BASE58.test(f.counterpartyWallet.trim()))
      e["counterpartyWallet"] = t(
        "Invalid public Solana address (32 to 44 base58 characters).",
        "Adresse Solana publique invalide (32 à 44 caractères base58).",
      );
    else if (f.counterpartyWallet.trim() === ME.walletAddress)
      e["counterpartyWallet"] = t(
        "The counterparty must use a different wallet from yours.",
        "La contrepartie doit avoir un wallet différent du vôtre.",
      );
  }
  return e;
}

function NewContract() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>(() => ({
    ...initial,
    refundConditions: t(
      "Full refund if delivery is not submitted before the due date.",
      "Remboursement intégral si la livraison n'est pas soumise avant l'échéance.",
    ),
  }));
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  const next = async () => {
    const e = validate(step, f);
    setErrors(e);
    if (Object.keys(e).length) return;
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    setSaving(true);
    try {
      const amountMinor = parseAmountToMinor(f.amount, DEMO_TOKEN.decimals)!;
      const other = {
        displayName: f.counterpartyName.trim(),
        walletAddress: f.counterpartyWallet.trim(),
        initials: f.counterpartyName
          .trim()
          .split(/\s+/)
          .map((w) => w[0] ?? "")
          .join("")
          .slice(0, 2)
          .toUpperCase(),
      };
      const c = await demoApi.create({
        title: f.title.trim(),
        description: f.description.trim(),
        amountMinor,
        tokenSymbol: DEMO_TOKEN.symbol,
        tokenDecimals: DEMO_TOKEN.decimals,
        tokenMint: DEMO_TOKEN.mint,
        network: "devnet",
        dueAt: new Date(`${f.dueAt}T18:00:00Z`).toISOString(),
        reviewDays: Number(f.reviewDays),
        acceptanceCriteria: f.criteria
          .filter((k) => k.checked && k.label.trim())
          .map((k) => ({ id: k.id, label: k.label.trim() })),
        splitAllowed: f.splitAllowed,
        refundConditions: f.refundConditions.trim(),
        buyer: f.myRole === "buyer" ? ME : other,
        seller: f.myRole === "seller" ? ME : other,
        creatorRole: f.myRole,
      });
      toast.success(
        t(
          "Draft created. You can now send it for acceptance.",
          "Brouillon créé. Vous pouvez l'envoyer pour acceptation.",
        ),
      );
      void navigate({ to: "/contrats/$contractId", params: { contractId: c.id } });
    } catch {
      toast.error(
        t(
          "The draft could not be created. Please try again.",
          "Le brouillon n'a pas pu être créé. Réessayez.",
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  const minor = parseAmountToMinor(f.amount, DEMO_TOKEN.decimals);

  return (
    <div className="animate-rise mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between">
        {step > 0 ? (
          <button
            type="button"
            onClick={() => setStep(step - 1)}
            aria-label={t("Previous step", "Étape précédente")}
            className="inline-flex size-10 items-center justify-center rounded-xl border border-border bg-card"
          >
            <ChevronLeft className="size-5" />
          </button>
        ) : (
          <Link
            to="/contrats"
            aria-label={t("Back to contracts", "Retour aux contrats")}
            className="inline-flex size-10 items-center justify-center rounded-xl border border-border bg-card"
          >
            <ChevronLeft className="size-5" />
          </Link>
        )}
        <p className="text-sm font-semibold">{t("New contract", "Nouveau contrat")}</p>
        <span className="tabular w-10 text-right text-sm text-muted-foreground">{step + 1}/4</span>
      </div>

      <ol
        className="mb-6 grid grid-cols-4 gap-2"
        aria-label={t("Creation steps", "Étapes de création")}
      >
        {getSteps().map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined}>
            <span
              className={cn(
                "block h-1 rounded-full transition-colors duration-200",
                i < step ? "bg-success" : i === step ? "bg-primary" : "bg-border",
              )}
            />
            <span
              className={cn(
                "mt-2 block text-xs font-semibold",
                i === step
                  ? "text-primary"
                  : i < step
                    ? "text-success-text"
                    : "text-muted-foreground",
              )}
            >
              {s}
            </span>
          </li>
        ))}
      </ol>

      <Card className="p-5 sm:p-7">
        {step === 0 ? (
          <Section
            title={t("Describe the agreement", "Décrivez l'engagement")}
            sub={t(
              "A clear title and precise description prevent misunderstandings.",
              "Un titre clair et une description précise évitent les malentendus.",
            )}
          >
            <Field
              id="title"
              label={t("Contract title", "Titre du contrat")}
              error={errors["title"]}
            >
              <Input
                id="title"
                value={f.title}
                onChange={(e) => set("title", e.target.value)}
                placeholder={t(
                  "e.g. E-commerce website — Development",
                  "Ex. Site e-commerce — Développement",
                )}
                className="h-12 rounded-xl bg-card"
              />
            </Field>
            <Field
              id="description"
              label="Description"
              error={errors["description"]}
              help={t(
                "Purpose, deliverables and main terms.",
                "Objet, livrables et modalités principales.",
              )}
            >
              <Textarea
                id="description"
                value={f.description}
                onChange={(e) => set("description", e.target.value)}
                rows={5}
                className="rounded-xl bg-card"
              />
            </Field>
          </Section>
        ) : null}

        {step === 1 ? (
          <Section
            title={t("Financial terms", "Conditions financières")}
            sub={t(
              "They are locked as soon as the contract is funded.",
              "Elles seront figées dès le financement.",
            )}
          >
            <Field
              id="amount"
              label={t("Amount to secure", "Montant à sécuriser")}
              error={errors["amount"]}
            >
              <div className="relative">
                <Input
                  id="amount"
                  inputMode="decimal"
                  value={f.amount}
                  onChange={(e) => set("amount", e.target.value)}
                  placeholder={t("4,250.00", "4 250,00")}
                  className="tabular h-14 rounded-xl bg-card pr-24 text-xl font-bold"
                />
                <span className="absolute top-1/2 right-2 inline-flex -translate-y-1/2 items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1.5 text-xs font-bold">
                  <span className="size-3.5 rounded-full bg-secondary" aria-hidden="true" /> TPT
                </span>
              </div>
            </Field>
            <p className="-mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
              <AlertTriangle className="size-3.5" aria-hidden="true" />{" "}
              {t(
                "SPL test token · Solana Devnet · no real value",
                "Token de test SPL · Solana Devnet · aucune valeur réelle",
              )}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field id="dueAt" label={t("Due date", "Échéance")} error={errors["dueAt"]}>
                <div className="relative">
                  <Calendar
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="dueAt"
                    type="date"
                    value={f.dueAt}
                    onChange={(e) => set("dueAt", e.target.value)}
                    className="h-12 rounded-xl bg-card pl-9"
                  />
                </div>
              </Field>
              <Field
                id="reviewDays"
                label={t("Review period (days)", "Délai de revue (jours)")}
                error={errors["reviewDays"]}
              >
                <div className="relative">
                  <Clock
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="reviewDays"
                    type="number"
                    min={1}
                    max={60}
                    value={f.reviewDays}
                    onChange={(e) => set("reviewDays", e.target.value)}
                    className="h-12 rounded-xl bg-card pl-9"
                  />
                </div>
              </Field>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">
                {t("Acceptance criteria", "Critères d'acceptation")}
              </p>
              <div className="divide-y divide-border rounded-2xl border border-border">
                {f.criteria.map((k, i) => (
                  <div key={k.id} className="flex items-center gap-3 px-3 py-2">
                    <input
                      type="checkbox"
                      checked={k.checked}
                      onChange={(e) =>
                        set(
                          "criteria",
                          f.criteria.map((x) =>
                            x.id === k.id ? { ...x, checked: e.target.checked } : x,
                          ),
                        )
                      }
                      aria-label={t(`Include criterion ${i + 1}`, `Inclure le critère ${i + 1}`)}
                      className="size-5 shrink-0 accent-[var(--secondary)]"
                    />
                    <input
                      value={k.label}
                      onChange={(e) =>
                        set(
                          "criteria",
                          f.criteria.map((x) =>
                            x.id === k.id ? { ...x, label: e.target.value } : x,
                          ),
                        )
                      }
                      placeholder={t(
                        "e.g. Responsive site deployed to production",
                        "Ex. Site responsive livré en production",
                      )}
                      aria-label={t(`Criterion ${i + 1}`, `Critère ${i + 1}`)}
                      className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                    />
                    {f.criteria.length > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          set(
                            "criteria",
                            f.criteria.filter((x) => x.id !== k.id),
                          )
                        }
                        aria-label={t(`Remove criterion ${i + 1}`, `Supprimer le critère ${i + 1}`)}
                        className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
              {errors["criteria"] ? (
                <p className="mt-1.5 text-xs text-danger-text">{errors["criteria"]}</p>
              ) : null}
              <button
                type="button"
                onClick={() =>
                  set("criteria", [
                    ...f.criteria,
                    { id: `k${Date.now()}`, label: "", checked: true },
                  ])
                }
                className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-primary"
              >
                <Plus className="size-4" aria-hidden="true" />{" "}
                {t("Add a criterion", "Ajouter un critère")}
              </button>
            </div>
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-border p-4">
              <div>
                <Label htmlFor="split" className="text-sm font-semibold">
                  {t("Split in case of dispute", "Partage en cas de litige")}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t(
                    "The arbitrator may split the funds between the parties.",
                    "L'arbitre peut répartir les fonds entre les parties.",
                  )}
                </p>
              </div>
              <Switch
                id="split"
                checked={f.splitAllowed}
                onCheckedChange={(v) => set("splitAllowed", v)}
              />
            </div>
            <Field id="refund" label={t("Refund conditions", "Conditions de remboursement")}>
              <Textarea
                id="refund"
                value={f.refundConditions}
                onChange={(e) => set("refundConditions", e.target.value)}
                rows={2}
                className="rounded-xl bg-card"
              />
            </Field>
          </Section>
        ) : null}

        {step === 2 ? (
          <Section
            title={t("Contract parties", "Parties au contrat")}
            sub={t(
              "Each party will accept exactly the same version.",
              "Chaque partie acceptera exactement la même version.",
            )}
          >
            <div>
              <p className="mb-2 text-sm font-medium">{t("Your role", "Votre rôle")}</p>
              <div
                role="radiogroup"
                aria-label={t("Your role", "Votre rôle")}
                className="grid grid-cols-2 gap-2"
              >
                {(
                  [
                    [
                      "seller",
                      t("Seller / provider", "Vendeur / prestataire"),
                      t("You receive the funds", "Vous recevez les fonds"),
                    ],
                    [
                      "buyer",
                      t("Buyer / client", "Acheteur / client"),
                      t("You deposit the funds", "Vous déposez les fonds"),
                    ],
                  ] as const
                ).map(([v, l, h]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={f.myRole === v}
                    onClick={() => set("myRole", v)}
                    className={cn(
                      "rounded-2xl border p-4 text-left transition-colors",
                      f.myRole === v
                        ? "border-primary bg-primary-soft"
                        : "border-border hover:bg-muted",
                    )}
                  >
                    <p className="text-sm font-semibold">{l}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{h}</p>
                  </button>
                ))}
              </div>
            </div>
            <Field
              id="cpName"
              label={
                f.myRole === "seller"
                  ? t("Buyer name", "Nom de l'acheteur")
                  : t("Seller name", "Nom du vendeur")
              }
              error={errors["counterpartyName"]}
            >
              <Input
                id="cpName"
                value={f.counterpartyName}
                onChange={(e) => set("counterpartyName", e.target.value)}
                placeholder={t("e.g. Kodjo Studio", "Ex. Kodjo Studio")}
                className="h-12 rounded-xl bg-card"
              />
            </Field>
            <Field
              id="cpWallet"
              label={t(
                "Counterparty public wallet address",
                "Adresse wallet publique de la contrepartie",
              )}
              error={errors["counterpartyWallet"]}
              help={t(
                "Public Solana address only. Never share a private key.",
                "Adresse Solana publique uniquement. Ne partagez jamais une clé privée.",
              )}
            >
              <Input
                id="cpWallet"
                value={f.counterpartyWallet}
                onChange={(e) => set("counterpartyWallet", e.target.value)}
                placeholder="3Fh2…vL8a"
                className="h-12 rounded-xl bg-card font-mono text-sm"
                spellCheck={false}
                autoComplete="off"
              />
            </Field>
            <div className="rounded-2xl bg-muted p-4 text-sm">
              <p className="font-semibold">{t("Demo arbitrator", "Arbitre de démonstration")}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t(
                  "Mr. Sossou · appointed at creation, independent of both parties. He can only choose an outcome provided for by the contract.",
                  "M. Sossou · désigné à la création, indépendant des parties. Il ne peut choisir qu'une issue prévue par le contrat.",
                )}
              </p>
            </div>
          </Section>
        ) : null}

        {step === 3 ? (
          <Section
            title={t("Review", "Vérification")}
            sub={t(
              "Review before creating the draft. Nothing is locked at this step.",
              "Relisez avant de créer le brouillon. Rien n'est verrouillé à cette étape.",
            )}
          >
            <dl className="divide-y divide-border rounded-2xl border border-border px-4 text-sm">
              <Row k={t("Title", "Titre")} v={f.title} />
              <Row
                k={t("Amount", "Montant")}
                v={
                  minor ? (
                    <Amount minor={minor} decimals={DEMO_TOKEN.decimals} symbol="TPT" size="sm" />
                  ) : (
                    "—"
                  )
                }
              />
              <Row k={t("Network", "Réseau")} v={<NetworkBadge />} />
              <Row
                k={t("Due date", "Échéance")}
                v={f.dueAt ? formatDate(`${f.dueAt}T18:00:00Z`) : "—"}
              />
              <Row
                k={t("Review period", "Délai de revue")}
                v={`${f.reviewDays} ${t("days", "jours")}`}
              />
              <Row
                k={t("Split in dispute", "Partage en litige")}
                v={f.splitAllowed ? t("Allowed", "Autorisé") : t("Not provided", "Non prévu")}
              />
              <Row
                k={f.myRole === "seller" ? t("Buyer", "Acheteur") : t("Seller", "Vendeur")}
                v={f.counterpartyName}
              />
            </dl>
            <ul className="space-y-1.5">
              {f.criteria
                .filter((k) => k.checked && k.label.trim())
                .map((k) => (
                  <li key={k.id} className="flex items-start gap-2 text-sm">
                    <Check className="mt-0.5 size-4 text-success-text" aria-hidden="true" />{" "}
                    {k.label}
                  </li>
                ))}
            </ul>
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <DemoTag />{" "}
              {t(
                "Saved in the local demo until the TrustPay API is connected.",
                "Enregistré dans la démo locale, en attendant l'API TrustPay.",
              )}
            </p>
          </Section>
        ) : null}

        <Button size="lg" className="mt-6 w-full" onClick={next} disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : null}
          {step < 3 ? t("Continue", "Continuer") : t("Create draft", "Créer le brouillon")}
          {step < 3 ? <ChevronRight /> : null}
        </Button>
      </Card>
    </div>
  );
}

function Section({
  title,
  sub,
  children,
}: {
  title: string;
  sub: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{sub}</p>
      </div>
      {children}
    </div>
  );
}

function Field({
  id,
  label,
  error,
  help,
  children,
}: {
  id: string;
  label: string;
  error?: string | undefined;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">
        {label}
      </Label>
      {children}
      {error ? (
        <p className="text-xs text-danger-text" role="alert">
          {error}
        </p>
      ) : help ? (
        <p className="text-xs text-muted-foreground">{help}</p>
      ) : null}
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="min-w-0 truncate text-right font-semibold">{v}</dd>
    </div>
  );
}
