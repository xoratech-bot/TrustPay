import {
  AlertTriangle,
  Check,
  FileSignature,
  Lock,
  Loader2,
  ShieldCheck,
  Upload,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Amount, DemoTag, NetworkBadge } from "./bits";
import type { Contract } from "@/lib/trustpay/types";
import { formatAmount, formatDate, shortAddress } from "@/lib/trustpay/format";
import { useWallet } from "@/lib/wallet";
import { t } from "@/lib/i18n";

interface Base {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  contract: Contract;
  pending: boolean;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border py-3 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-semibold">{children}</span>
    </div>
  );
}

function HeaderIcon({ icon: Icon }: { icon: typeof Lock }) {
  return (
    <span
      className="mx-auto inline-flex size-14 items-center justify-center rounded-2xl bg-gradient-primary text-primary-foreground shadow-primary"
      aria-hidden="true"
    >
      <Icon className="size-7" />
    </span>
  );
}

/** Acceptance: shows the exact version the party is about to accept. */
export function AcceptDialog({
  open,
  onOpenChange,
  contract: c,
  pending,
  onConfirm,
}: Base & { onConfirm: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader className="text-center sm:text-center">
          <HeaderIcon icon={FileSignature} />
          <DialogTitle className="mt-3 text-xl">
            {t(`Accept version ${c.version}`, `Accepter la version ${c.version}`)}
          </DialogTitle>
          <DialogDescription>
            {t(
              "You are accepting exactly the terms below. Any later change will require an amendment accepted by both parties.",
              "Vous acceptez exactement les conditions ci-dessous. Toute modification ultérieure exigera un avenant accepté par les deux parties.",
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-2xl border border-border bg-card px-4">
          <Row label={t("Contract", "Contrat")}>
            #{c.reference} · v{c.version}
          </Row>
          <Row label={t("Amount", "Montant")}>
            <Amount
              minor={c.amountMinor}
              decimals={c.tokenDecimals}
              symbol={c.tokenSymbol}
              size="sm"
            />
          </Row>
          <Row label={t("Due date", "Échéance")}>{formatDate(c.dueAt)}</Row>
          <Row label={t("Review period", "Délai de revue")}>
            {c.reviewDays} {t("days", "jours")}
          </Row>
          <Row label={t("Split in case of dispute", "Partage en cas de litige")}>
            {c.splitAllowed ? t("Allowed", "Autorisé") : t("Not provided", "Non prévu")}
          </Row>
        </div>
        <div>
          <p className="text-sm font-semibold">
            {t("Acceptance criteria", "Critères d'acceptation")}
          </p>
          <ul className="mt-2 space-y-1.5">
            {c.acceptanceCriteria.map((k) => (
              <li key={k.id} className="flex items-start gap-2 text-sm">
                <Check className="mt-0.5 size-4 shrink-0 text-success-text" aria-hidden="true" />{" "}
                {k.label}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            {t("Refund", "Remboursement")} : {c.refundConditions}
          </p>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("Cancel", "Annuler")}
          </Button>
          <Button onClick={onConfirm} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Check />}{" "}
            {t(`I accept version ${c.version}`, `J'accepte la version ${c.version}`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "{t("Review before signing", "Vérifiez avant de signer")}" — funding the escrow. In this demo nothing is sent on-chain. */
export function FundDialog({
  open,
  onOpenChange,
  contract: c,
  pending,
  onConfirm,
}: Base & { onConfirm: () => void }) {
  const w = useWallet();
  const connected = w.status === "connected";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader className="text-center sm:text-center">
          <HeaderIcon icon={ShieldCheck} />
          <DialogTitle className="mt-3 text-xl">
            {t("Review before signing", "Vérifiez avant de signer")}
          </DialogTitle>
          <DialogDescription>
            {t(
              "Your wallet will sign a deposit to the TrustPay program escrow account.",
              "Votre wallet va signer un dépôt vers le compte escrow du programme TrustPay.",
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-2xl border border-border bg-card px-4">
          <Row label={t("Network", "Réseau")}>
            <NetworkBadge />
          </Row>
          <Row label={t("Amount", "Montant")}>
            <span className="tabular">
              {formatAmount(c.amountMinor, c.tokenDecimals)} {c.tokenSymbol}
            </span>
          </Row>
          <Row label="Token">
            {c.tokenSymbol} · {t("SPL test token", "token de test SPL")}
          </Row>
          <Row label="Destination">
            <span className="font-mono text-xs">
              {t("Escrow PDA · provided by the API", "Escrow PDA · fourni par l'API")}
            </span>
          </Row>
          <Row label={t("Signing wallet", "Wallet signataire")}>
            <span className="font-mono text-xs">
              {w.address ? shortAddress(w.address) : t("Not connected", "Non connecté")}
            </span>
          </Row>
        </div>
        <div className="flex gap-3 rounded-2xl border border-warning/40 bg-warning-soft p-3.5 text-sm">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-warning-text" aria-hidden="true" />
          <p>
            {t(
              "TrustPay will never ask for your seed phrase. Signing happens only in your wallet.",
              "TrustPay ne vous demandera jamais votre phrase secrète. La signature se fait uniquement dans votre wallet.",
            )}
          </p>
        </div>
        <div className="flex gap-3 rounded-2xl border border-dashed border-border p-3.5 text-xs text-muted-foreground">
          <DemoTag />
          <p>
            {t(
              "The escrow program is not yet connected to this interface. This button simulates the deposit: no transaction is sent to Solana and the resulting status is marked as simulated.",
              "Le programme escrow n'est pas encore relié à cette interface. Ce bouton simule le dépôt : aucune transaction n'est envoyée sur Solana et le statut affiché sera marqué comme simulé.",
            )}
          </p>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("Cancel", "Annuler")}
          </Button>
          {connected ? (
            <Button onClick={onConfirm} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Wallet />}{" "}
              {t("Simulate signature", "Simuler la signature")}
            </Button>
          ) : (
            <Link to="/connexion" className={buttonVariants()}>
              <Wallet /> {t("Connect a wallet", "Connecter un wallet")}
            </Link>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TextActionDialog({
  open,
  onOpenChange,
  pending,
  onConfirm,
  kind,
}: Omit<Base, "contract"> & {
  onConfirm: (text: string) => void;
  kind: "delivery" | "dispute" | "evidence";
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const cfg = {
    delivery: {
      icon: Upload,
      title: t("Submit delivery", "Soumettre la livraison"),
      desc: t(
        "Describe the deliverable. The buyer will have the review period to confirm or contest it.",
        "Décrivez le livrable remis. L'acheteur disposera du délai de revue pour confirmer ou contester.",
      ),
      label: t(
        "Deliverable description or evidence reference",
        "Description du livrable ou référence de preuve",
      ),
      cta: t("Submit delivery", "Soumettre la livraison"),
      min: 5,
    },
    dispute: {
      icon: AlertTriangle,
      title: t("Open a dispute", "Ouvrir un litige"),
      desc: t(
        "Funds will stay frozen in escrow: neither party can move them alone. A designated arbitrator will review evidence from both parties.",
        "Les fonds resteront gelés dans l'escrow : aucune partie ne pourra les déplacer seule. Un arbitre désigné examinera les preuves des deux parties.",
      ),
      label: t("Reason for the dispute", "Motif du litige"),
      cta: t("Open dispute", "Ouvrir le litige"),
      min: 15,
    },
    evidence: {
      icon: Upload,
      title: t("Add evidence", "Ajouter une preuve"),
      desc: t(
        "Evidence is timestamped and its fingerprint is kept. A single image is not conclusive proof.",
        "La preuve est horodatée et son empreinte est conservée. Une simple image n'est pas une preuve définitive.",
      ),
      label: t("Evidence title", "Intitulé de la preuve"),
      cta: t("Add evidence", "Ajouter la preuve"),
      min: 5,
    },
  }[kind];
  const submit = () => {
    if (text.trim().length < cfg.min) {
      setError(
        t(`Enter at least ${cfg.min} characters.`, `Saisissez au moins ${cfg.min} caractères.`),
      );
      return;
    }
    setError(null);
    onConfirm(text.trim());
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) {
          setText("");
          setError(null);
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl">
            <cfg.icon className="size-5 text-primary" aria-hidden="true" /> {cfg.title}
          </DialogTitle>
          <DialogDescription>{cfg.desc}</DialogDescription>
        </DialogHeader>
        {kind === "dispute" ? (
          <div className="flex gap-3 rounded-2xl bg-danger-soft p-3.5 text-sm text-danger-text">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>
              {t(
                "Opening a dispute freezes release until an authorized decision provided for by the contract.",
                "Ouvrir un litige gèle la libération jusqu'à une décision autorisée, prévue par le contrat.",
              )}
            </p>
          </div>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor="action-text">{cfg.label}</Label>
          <Textarea
            id="action-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            aria-invalid={!!error}
            aria-describedby="action-text-help"
            className="rounded-xl bg-card"
          />
          <p
            id="action-text-help"
            className={error ? "text-xs text-danger-text" : "text-xs text-muted-foreground"}
          >
            {error ??
              t(
                "This text will be visible to the other party and the arbitrator.",
                "Ce texte sera visible par l'autre partie et par l'arbitre.",
              )}
          </p>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("Cancel", "Annuler")}
          </Button>
          <Button
            variant={kind === "dispute" ? "warning" : "default"}
            onClick={submit}
            disabled={pending}
          >
            {pending ? <Loader2 className="animate-spin" /> : <cfg.icon />} {cfg.cta}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ReleaseDialog({
  open,
  onOpenChange,
  contract: c,
  pending,
  onConfirm,
}: Base & { onConfirm: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader className="text-center sm:text-center">
          <HeaderIcon icon={Check} />
          <DialogTitle className="mt-3 text-xl">
            {t("Confirm receipt", "Confirmer la réception")}
          </DialogTitle>
          <DialogDescription>
            {t(
              `You confirm that the acceptance criteria are met. Funds will be released to ${c.seller.displayName}. This action can only be performed once.`,
              `Vous confirmez que les critères d'acceptation sont remplis. Les fonds seront libérés à ${c.seller.displayName}. Cette action ne peut être effectuée qu'une seule fois.`,
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-2xl border border-border bg-card px-4">
          <Row label={t("Beneficiary", "Bénéficiaire")}>{c.seller.displayName}</Row>
          <Row label={t("Amount released", "Montant libéré")}>
            <Amount
              minor={c.amountMinor}
              decimals={c.tokenDecimals}
              symbol={c.tokenSymbol}
              size="sm"
            />
          </Row>
        </div>
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <DemoTag />{" "}
          {t(
            "Simulated release: no real transaction.",
            "Libération simulée : aucune transaction réelle.",
          )}
        </p>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("Cancel", "Annuler")}
          </Button>
          <Button onClick={onConfirm} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Check />}{" "}
            {t("Confirm and release", "Confirmer et libérer")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
