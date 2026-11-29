import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CircleHelp,
  FilePlus2,
  KeyRound,
  Loader2,
  RefreshCw,
  Shield,
  Wallet,
} from "lucide-react";
import { useEffect, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/tp/app-shell";
import { Card, SectionTitle } from "@/components/tp/bits";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useWallet } from "@/lib/wallet";
import {
  acceptContract,
  confirmCompletion,
  confirmTransaction,
  createContract,
  getApiHealth,
  getContract,
  getContractDispute,
  getFundingIntent,
  listContracts,
  openDispute,
  recordDisputeDecision,
  submitDeliveryEvidence,
  submitDisputeEvidence,
  TrustPayApiError,
  type ApiContract,
  type ApiContractDetails,
  type ApiDispute,
  type ApiEvidence,
  type DisputeDecisionInput,
  type FundingIntent,
  type TransactionOperation,
} from "@/lib/trustpay/api";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/_app/workspace")({
  head: () => ({
    meta: [
      { title: "Live API workspace — TrustPay" },
      {
        name: "description",
        content: "Manage TrustPay contracts using the authenticated Devnet API.",
      },
    ],
  }),
  component: LiveWorkspace,
});

const STATUSES = [
  "DRAFT",
  "PENDING_ACCEPTANCE",
  "ACCEPTED",
  "FUNDED",
  "IN_PROGRESS",
  "DELIVERED",
  "DISPUTED",
  "RELEASED",
  "REFUNDED",
  "EXPIRED",
  "CONFIRMED",
  "AWAITING_CLAIMS",
  "PARTIALLY_SETTLED",
  "SETTLED",
  "CANCELLED",
] as const;

const OPERATIONS: TransactionOperation[] = [
  "initialize",
  "deposit",
  "deliver",
  "confirm_receipt",
  "open_dispute",
  "decide",
  "expire",
  "release",
  "claim",
  "cancel",
  "close_escrow",
];

function messageOf(error: unknown): string {
  return error instanceof Error
    ? error.message
    : t("The request failed. Please try again.", "La requête a échoué. Réessayez.");
}

function LiveWorkspace() {
  const wallet = useWallet();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState("");
  const health = useQuery({ queryKey: ["trustpay-api-health"], queryFn: getApiHealth, retry: 1 });
  const contractList = useQuery({
    queryKey: ["trustpay-api-contracts", wallet.address],
    queryFn: () => listContracts(wallet.sessionToken!),
    enabled: !!wallet.sessionToken && !!wallet.address,
  });
  const selected = useQuery({
    queryKey: ["trustpay-api-contract", wallet.address, selectedId],
    queryFn: () => getContract(wallet.sessionToken!, selectedId),
    enabled: !!wallet.sessionToken && !!selectedId,
  });
  const invalidateContracts = async (contractId?: string) => {
    await queryClient.invalidateQueries({ queryKey: ["trustpay-api-contracts", wallet.address] });
    if (contractId) {
      await queryClient.invalidateQueries({
        queryKey: ["trustpay-api-contract", wallet.address, contractId],
      });
      await queryClient.invalidateQueries({
        queryKey: ["trustpay-api-dispute", wallet.address, contractId],
      });
    }
  };

  useEffect(() => {
    const firstContract = contractList.data?.[0];
    if (!selectedId && firstContract) setSelectedId(firstContract.id);
  }, [contractList.data, selectedId]);

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow={t("Wallet-authenticated Devnet API", "API Devnet authentifiée par wallet")}
        title={t("Live workspace", "Espace connecté")}
      />

      <Card className="mb-5 flex items-start gap-3 p-4">
        <Shield className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {t(
              "Real API data; no simulated payment actions",
              "Données réelles de l’API ; aucune action de paiement simulée",
            )}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(
              "The API can record and verify workflow steps. This interface does not build or submit Solana transactions; those steps remain clearly marked below.",
              "L’API peut enregistrer et vérifier les étapes du workflow. Cette interface ne construit ni ne soumet de transactions Solana ; ces étapes restent signalées ci-dessous.",
            )}
          </p>
        </div>
        <ApiHealthBadge loading={health.isPending} online={health.isSuccess} />
      </Card>

      {!wallet.sessionToken ? (
        <Card className="p-6 sm:p-8">
          <div className="mx-auto max-w-lg text-center">
            <Wallet className="mx-auto size-9 text-primary" aria-hidden="true" />
            <h2 className="mt-3 text-xl font-bold">
              {t("Authenticate with your wallet", "Authentifiez-vous avec votre wallet")}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {t(
                "TrustPay requests a one-time API challenge and asks Phantom to sign its exact message. The API returns a short-lived bearer session; no private key leaves your wallet.",
                "TrustPay demande un challenge API à usage unique et Phantom en signe le message exact. L’API renvoie une session bearer temporaire ; aucune clé privée ne quitte votre wallet.",
              )}
            </p>
            <Link to="/connexion" className={buttonVariants({ className: "mt-5" })}>
              <KeyRound />{" "}
              {wallet.address
                ? t("Sign in with Phantom", "Se connecter avec Phantom")
                : t("Connect Phantom", "Connecter Phantom")}
              <ArrowRight />
            </Link>
            {health.isError ? (
              <p className="mt-4 text-sm text-danger-text">{messageOf(health.error)}</p>
            ) : null}
          </div>
        </Card>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                {t("Authenticated wallet", "Wallet authentifié")}
              </p>
              <p className="truncate font-mono text-xs text-muted-foreground">{wallet.address}</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void invalidateContracts()}>
              <RefreshCw /> {t("Refresh", "Actualiser")}
            </Button>
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <div className="space-y-5">
              <CreateContractForm
                walletAddress={wallet.address!}
                token={wallet.sessionToken}
                onCreated={(contract) => {
                  setSelectedId(contract.id);
                  void invalidateContracts(contract.id);
                }}
              />
              <ContractList
                contracts={contractList.data ?? []}
                selectedId={selectedId}
                onSelect={setSelectedId}
                loading={contractList.isPending}
                error={contractList.error}
                retry={() => void contractList.refetch()}
              />
            </div>
            <div>
              {selected.isPending ? (
                <Card className="flex items-center justify-center gap-2 p-10 text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  {t("Loading contract…", "Chargement du contrat…")}
                </Card>
              ) : selected.isError ? (
                <ErrorCard error={selected.error} retry={() => void selected.refetch()} />
              ) : selected.data ? (
                <ContractWorkbench
                  contract={selected.data}
                  token={wallet.sessionToken}
                  walletAddress={wallet.address!}
                  signMessage={wallet.signMessage}
                  onChanged={() => invalidateContracts(selected.data!.id)}
                />
              ) : (
                <Card className="p-10 text-center text-sm text-muted-foreground">
                  {contractList.data?.length
                    ? t(
                        "Select a contract to view its API state and available actions.",
                        "Sélectionnez un contrat pour voir son état API et les actions disponibles.",
                      )
                    : t(
                        "No contracts are associated with this wallet yet.",
                        "Aucun contrat n’est encore associé à ce wallet.",
                      )}
                </Card>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ApiHealthBadge({ loading, online }: { loading: boolean; online: boolean }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-semibold">
      <span
        className={`size-2 rounded-full ${online ? "bg-success" : "bg-muted-foreground"}`}
        aria-hidden="true"
      />
      {loading ? t("Checking API", "Vérification API") : online ? "API online" : "API unavailable"}
    </span>
  );
}

function CreateContractForm({
  walletAddress,
  token,
  onCreated,
}: {
  walletAddress: string;
  token: string;
  onCreated: (contract: ApiContract) => void;
}) {
  const [role, setRole] = useState<"buyer" | "seller">("buyer");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [amountMinor, setAmountMinor] = useState("");
  const [tokenMint, setTokenMint] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [acceptanceCriteria, setAcceptanceCriteria] = useState("");
  const [counterpartyWallet, setCounterpartyWallet] = useState("");
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!/^[1-9][0-9]{0,19}$/.test(amountMinor)) {
      toast.error(
        t(
          "Enter a positive integer in token minor units.",
          "Saisissez un entier positif en unités minimales du token.",
        ),
      );
      return;
    }
    if (counterpartyWallet.trim() === walletAddress) {
      toast.error(
        t(
          "The buyer and seller must use different wallets.",
          "L’acheteur et le vendeur doivent utiliser des wallets différents.",
        ),
      );
      return;
    }
    setPending(true);
    try {
      const contract = await createContract(token, {
        title: title.trim(),
        description: description.trim(),
        amountMinor,
        tokenMint: tokenMint.trim(),
        dueAt: new Date(dueAt).toISOString(),
        acceptanceCriteria: acceptanceCriteria.trim(),
        buyerWallet: role === "buyer" ? walletAddress : counterpartyWallet.trim(),
        sellerWallet: role === "seller" ? walletAddress : counterpartyWallet.trim(),
      });
      toast.success(t("Draft created by the TrustPay API.", "Brouillon créé par l’API TrustPay."));
      onCreated(contract);
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setPending(false);
    }
  };

  return (
    <Card className="p-5">
      <SectionTitle>{t("Create API contract", "Créer un contrat API")}</SectionTitle>
      <p className="mb-4 text-xs text-muted-foreground">
        {t(
          "The API stores a draft and computes its canonical terms hash. No escrow is created until both parties accept and the required on-chain initialize/deposit transactions are confirmed.",
          "L’API enregistre un brouillon et calcule l’empreinte canonique des conditions. Aucun escrow n’est créé avant l’acceptation des deux parties et la confirmation des transactions on-chain requises.",
        )}
      </p>
      <form className="space-y-3" onSubmit={(event) => void submit(event)}>
        <Field
          label={t("Title", "Titre")}
          value={title}
          onChange={setTitle}
          minLength={3}
          maxLength={120}
          required
        />
        <div className="space-y-1.5">
          <Label htmlFor="api-description">{t("Description", "Description")}</Label>
          <Textarea
            id="api-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            minLength={10}
            maxLength={5000}
            required
            rows={3}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label={t("Amount (minor units)", "Montant (unités minimales)")}
            value={amountMinor}
            onChange={setAmountMinor}
            inputMode="numeric"
            pattern="[1-9][0-9]*"
            required
          />
          <Field
            label={t("SPL token mint", "Mint du token SPL")}
            value={tokenMint}
            onChange={setTokenMint}
            minLength={32}
            maxLength={44}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="api-due">{t("Due date and time", "Date et heure d’échéance")}</Label>
          <Input
            id="api-due"
            type="datetime-local"
            value={dueAt}
            onChange={(event) => setDueAt(event.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="api-criteria">{t("Acceptance criteria", "Critères d’acceptation")}</Label>
          <Textarea
            id="api-criteria"
            value={acceptanceCriteria}
            onChange={(event) => setAcceptanceCriteria(event.target.value)}
            minLength={10}
            maxLength={5000}
            required
            rows={3}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="api-role">{t("Your role", "Votre rôle")}</Label>
            <select
              id="api-role"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={role}
              onChange={(event) => setRole(event.target.value as "buyer" | "seller")}
            >
              <option value="buyer">{t("Buyer", "Acheteur")}</option>
              <option value="seller">{t("Seller", "Vendeur")}</option>
            </select>
          </div>
          <Field
            label={t("Other party wallet", "Wallet de l’autre partie")}
            value={counterpartyWallet}
            onChange={setCounterpartyWallet}
            minLength={32}
            maxLength={44}
            required
          />
        </div>
        <p className="break-all text-[11px] text-muted-foreground">
          {t("Authenticated wallet", "Wallet authentifié")}: {walletAddress}
        </p>
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <FilePlus2 />}
          {t("Create draft through API", "Créer le brouillon via l’API")}
        </Button>
      </form>
    </Card>
  );
}

function Field({
  label,
  value,
  onChange,
  ...props
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
} & Omit<ComponentProps<typeof Input>, "value" | "onChange">) {
  const id = `field-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} {...props} />
    </div>
  );
}

function ContractList({
  contracts,
  selectedId,
  onSelect,
  loading,
  error,
  retry,
}: {
  contracts: ApiContract[];
  selectedId: string;
  onSelect: (id: string) => void;
  loading: boolean;
  error: unknown;
  retry: () => void;
}) {
  return (
    <Card className="p-5">
      <SectionTitle
        action={<span className="text-xs text-muted-foreground">{contracts.length}</span>}
      >
        {t("Your API contracts", "Vos contrats API")}
      </SectionTitle>
      {loading ? (
        <p className="py-6 text-sm text-muted-foreground">
          {t("Loading contracts…", "Chargement des contrats…")}
        </p>
      ) : null}
      {error ? <InlineError error={error} retry={retry} /> : null}
      {!loading && !error && !contracts.length ? (
        <p className="py-6 text-sm text-muted-foreground">
          {t(
            "No contracts returned for this authenticated wallet.",
            "Aucun contrat associé à ce wallet authentifié.",
          )}
        </p>
      ) : null}
      <div className="space-y-2">
        {contracts.map((contract) => (
          <button
            key={contract.id}
            type="button"
            onClick={() => onSelect(contract.id)}
            aria-pressed={selectedId === contract.id}
            className={`w-full rounded-xl border p-3 text-left transition-colors ${selectedId === contract.id ? "border-primary bg-primary-soft" : "border-border bg-card hover:bg-muted"}`}
          >
            <span className="flex items-start justify-between gap-2">
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{contract.title}</span>
                <span className="mt-1 block font-mono text-[11px] text-muted-foreground">
                  {contract.id}
                </span>
              </span>
              <span className="shrink-0 rounded-full border border-border px-2 py-1 text-[10px] font-semibold">
                {contract.status}
              </span>
            </span>
            <span className="mt-2 block text-xs text-muted-foreground">
              {contract.amountMinor} {t("minor units", "unités minimales")} ·{" "}
              {new Date(contract.updatedAt).toLocaleDateString()}
            </span>
          </button>
        ))}
      </div>
    </Card>
  );
}

function ContractWorkbench({
  contract,
  token,
  walletAddress,
  signMessage,
  onChanged,
}: {
  contract: ApiContractDetails;
  token: string;
  walletAddress: string;
  signMessage: (message: string) => Promise<string>;
  onChanged: () => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const [fundingIntent, setFundingIntent] = useState<FundingIntent | null>(null);
  const [evidenceType, setEvidenceType] = useState<ApiEvidence["type"]>("url");
  const [evidenceReference, setEvidenceReference] = useState("");
  const [disputeReason, setDisputeReason] = useState("");
  const [disputeEvidence, setDisputeEvidence] = useState("");
  const [decision, setDecision] = useState<"release" | "refund" | "partial">("release");
  const [buyerAllocation, setBuyerAllocation] = useState("0");
  const [sellerAllocation, setSellerAllocation] = useState(contract.amountMinor);
  const [operation, setOperation] = useState<TransactionOperation>("initialize");
  const [signature, setSignature] = useState("");
  const [escrowPda, setEscrowPda] = useState(contract.escrowPda ?? "");
  const buyer = walletAddress === contract.buyerWallet;
  const seller = walletAddress === contract.sellerWallet;
  const isParty = buyer || seller;
  const ownAcceptance = contract.events.some(
    (event) =>
      event.action === "CONTRACT_ACCEPTED" &&
      event.actorWallet === walletAddress &&
      event.metadata?.["version"] === contract.version,
  );

  const disputeQuery = useQuery({
    queryKey: ["trustpay-api-dispute", walletAddress, contract.id],
    queryFn: () => getContractDispute(token, contract.id),
    enabled: ["DISPUTED", "AWAITING_CLAIMS", "PARTIALLY_SETTLED"].includes(contract.status),
    retry: false,
  });

  const perform = async <T,>(action: () => Promise<T>, success: (result: T) => string) => {
    setPending(true);
    try {
      const result = await action();
      toast.success(success(result));
      await onChanged();
      return result;
    } catch (error) {
      const detail =
        error instanceof TrustPayApiError && error.status === 202
          ? t(
              "The transaction is not confirmed yet. Retry with the same signature after it confirms on Devnet.",
              "La transaction n’est pas encore confirmée. Réessayez avec la même signature après sa confirmation sur Devnet.",
            )
          : messageOf(error);
      toast.error(detail);
      return undefined;
    } finally {
      setPending(false);
    }
  };

  const accept = () => {
    const termsHash = contract.termsHash;
    if (!termsHash) {
      toast.error(
        t(
          "The API did not return a canonical terms hash; acceptance is unavailable.",
          "L’API n’a pas renvoyé d’empreinte canonique ; l’acceptation n’est pas disponible.",
        ),
      );
      return;
    }
    const message = `TrustPay contract acceptance\nContract: ${contract.id}\nVersion: ${contract.version}\nTerms: ${termsHash}`;
    void perform(
      async () =>
        acceptContract(token, contract.id, {
          acceptedVersion: contract.version,
          termsHash,
          signature: await signMessage(message),
        }),
      () =>
        t(
          "Wallet-signed acceptance recorded by the API.",
          "Acceptation signée par le wallet et enregistrée par l’API.",
        ),
    );
  };

  const submitEvidence = (event: FormEvent<HTMLFormElement>, disputeId?: string) => {
    event.preventDefault();
    const evidence = {
      type: evidenceType,
      storageReference: evidenceReference.trim(),
    } satisfies ApiEvidence;
    void perform<
      ApiEvidence | (ApiContract & { onChainActionRequired: true; requiredInstruction: "deliver" })
    >(
      () =>
        disputeId
          ? submitDisputeEvidence(token, disputeId, evidence)
          : submitDeliveryEvidence(token, contract.id, evidence),
      (result) =>
        "requiredInstruction" in result
          ? t(
              "Delivery evidence recorded. The seller's on-chain deliver transaction is still required.",
              "Preuve de livraison enregistrée. La transaction on-chain deliver du vendeur reste nécessaire.",
            )
          : t("Dispute evidence recorded by the API.", "Preuve de litige enregistrée par l’API."),
    ).then((result) => {
      if (result) setEvidenceReference("");
    });
  };

  const submitDecision = (event: FormEvent<HTMLFormElement>, dispute: ApiDispute) => {
    event.preventDefault();
    const input: DisputeDecisionInput =
      decision === "partial"
        ? { decision, buyerAmountMinor: buyerAllocation, sellerAmountMinor: sellerAllocation }
        : { decision };
    if (decision === "partial") {
      try {
        if (BigInt(buyerAllocation) + BigInt(sellerAllocation) !== BigInt(contract.amountMinor)) {
          toast.error(
            t(
              "The two integer allocations must sum exactly to the contract amount.",
              "Les deux allocations entières doivent être égales exactement au montant du contrat.",
            ),
          );
          return;
        }
      } catch {
        toast.error(
          t("Enter valid integer allocations.", "Saisissez des allocations entières valides."),
        );
        return;
      }
    }
    void perform(
      () => recordDisputeDecision(token, dispute.id, input),
      () =>
        t(
          "Decision recorded by the API only. On-chain decide and individual claims are still required.",
          "Décision enregistrée par l’API uniquement. La transaction on-chain decide et les claims individuels restent nécessaires.",
        ),
    );
  };

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[11px] text-muted-foreground">{contract.id}</p>
          <h2 className="mt-1 text-xl font-bold">{contract.title}</h2>
        </div>
        <span className="rounded-full border border-border px-3 py-1 text-xs font-semibold">
          {contract.status}
        </span>
      </div>

      <div className="mt-4 grid gap-3 rounded-xl border border-border bg-muted/40 p-4 text-sm sm:grid-cols-2">
        <Data
          label={t("Amount", "Montant")}
          value={`${contract.amountMinor} ${t("minor units", "unités minimales")}`}
        />
        <Data label={t("Token mint", "Mint du token")} value={contract.tokenMint} mono />
        <Data label={t("Buyer", "Acheteur")} value={contract.buyerWallet} mono />
        <Data label={t("Seller", "Vendeur")} value={contract.sellerWallet} mono />
        <Data label={t("Due", "Échéance")} value={new Date(contract.dueAt).toLocaleString()} />
        <Data label="Network" value={contract.network} />
      </div>
      <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">
        {contract.description}
      </p>
      <div className="mt-4 rounded-xl border border-border p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("Acceptance criteria", "Critères d’acceptation")}
        </p>
        <p className="mt-1 whitespace-pre-wrap text-sm">{contract.acceptanceCriteria}</p>
        {contract.termsHash ? (
          <p className="mt-3 break-all font-mono text-[11px] text-muted-foreground">
            {contract.termsHash}
          </p>
        ) : null}
      </div>

      <div className="mt-5 space-y-3">
        <SectionTitle>{t("Available API workflow", "Workflow API disponible")}</SectionTitle>
        {(contract.status === "DRAFT" || contract.status === "PENDING_ACCEPTANCE") && isParty ? (
          <ActionCard
            title={
              ownAcceptance
                ? t("Your acceptance is recorded", "Votre acceptation est enregistrée")
                : t("Accept current contract terms", "Accepter les conditions actuelles")
            }
            description={t(
              "Acceptance requires Phantom to sign the exact message containing the contract ID, version, and canonical terms hash.",
              "L’acceptation exige que Phantom signe le message exact contenant l’identifiant du contrat, sa version et l’empreinte canonique.",
            )}
            action={
              ownAcceptance ? undefined : (
                <Button onClick={accept} disabled={pending || !contract.termsHash}>
                  <Check />
                  {t("Review and sign", "Vérifier et signer")}
                </Button>
              )
            }
          />
        ) : null}

        {contract.status === "ACCEPTED" && buyer ? (
          <ActionCard
            title={t("Funding intent", "Intention de financement")}
            description={t(
              "The API can return the verified Devnet accounts and initialize/deposit parameters. This interface cannot build or submit those Solana transactions.",
              "L’API peut renvoyer les comptes Devnet vérifiés et les paramètres initialize/deposit. Cette interface ne peut pas construire ni soumettre ces transactions Solana.",
            )}
            action={
              <Button
                variant="outline"
                disabled={pending}
                onClick={() =>
                  void perform(
                    () => getFundingIntent(token, contract.id),
                    (intent) => {
                      setFundingIntent(intent);
                      return t(
                        "Funding parameters loaded from the API.",
                        "Paramètres de financement chargés depuis l’API.",
                      );
                    },
                  )
                }
              >
                <Wallet />
                {t("Get funding intent", "Obtenir l’intention")}
              </Button>
            }
          />
        ) : null}
        {fundingIntent ? <FundingIntentCard intent={fundingIntent} /> : null}

        {["FUNDED", "IN_PROGRESS"].includes(contract.status) && seller ? (
          <EvidenceForm
            title={t("Submit delivery evidence", "Soumettre une preuve de livraison")}
            description={t(
              "The API records delivery evidence and advances its state. The on-chain deliver transaction must still be separately signed and confirmed.",
              "L’API enregistre la preuve de livraison et fait avancer son état. La transaction on-chain deliver doit encore être signée et confirmée séparément.",
            )}
            type={evidenceType}
            setType={setEvidenceType}
            reference={evidenceReference}
            setReference={setEvidenceReference}
            pending={pending}
            onSubmit={(event) => submitEvidence(event)}
          />
        ) : null}

        {contract.status === "DELIVERED" && buyer ? (
          <ActionCard
            title={t("Confirm receipt", "Confirmer la réception")}
            description={t(
              "This API call records the receipt-confirmation intent only. It does not release funds; the buyer must separately sign and confirm the on-chain confirm_receipt transaction.",
              "Cet appel API enregistre uniquement l’intention de confirmer la réception. Il ne libère pas les fonds ; l’acheteur doit signer et confirmer séparément la transaction on-chain confirm_receipt.",
            )}
            action={
              <Button
                variant="outline"
                disabled={pending}
                onClick={() =>
                  void perform(
                    () => confirmCompletion(token, contract.id),
                    () =>
                      t(
                        "Receipt intent recorded. On-chain confirmation is still required.",
                        "Intention de réception enregistrée. La confirmation on-chain reste nécessaire.",
                      ),
                  )
                }
              >
                <Check />
                {t("Record receipt intent", "Enregistrer l’intention")}
              </Button>
            }
          />
        ) : null}

        {["FUNDED", "IN_PROGRESS", "DELIVERED"].includes(contract.status) && isParty ? (
          <form
            className="space-y-3 rounded-xl border border-border p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void perform(
                () => openDispute(token, contract.id, disputeReason.trim()),
                () =>
                  t(
                    "Dispute recorded by the API. The on-chain open_dispute transaction is still required.",
                    "Litige enregistré par l’API. La transaction on-chain open_dispute reste nécessaire.",
                  ),
              ).then((result) => {
                if (result) setDisputeReason("");
              });
            }}
          >
            <div>
              <p className="font-semibold">{t("Open a dispute", "Ouvrir un litige")}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t(
                  "Only the API dispute record is created here. Funds are not proven frozen until the matching on-chain transaction is confirmed.",
                  "Seul le dossier de litige API est créé ici. Le gel des fonds n’est pas établi avant la confirmation de la transaction on-chain correspondante.",
                )}
              </p>
            </div>
            <Textarea
              value={disputeReason}
              onChange={(event) => setDisputeReason(event.target.value)}
              minLength={10}
              maxLength={5000}
              rows={3}
              placeholder={t(
                "Explain the dispute (at least 10 characters)",
                "Expliquez le litige (au moins 10 caractères)",
              )}
              required
            />
            <Button type="submit" variant="outline" disabled={pending}>
              <AlertCircle />
              {t("Record dispute", "Enregistrer le litige")}
            </Button>
          </form>
        ) : null}

        {disputeQuery.data ? (
          <DisputeWorkspace
            dispute={disputeQuery.data}
            contract={contract}
            walletAddress={walletAddress}
            token={token}
            evidenceType={evidenceType}
            setEvidenceType={setEvidenceType}
            evidenceReference={disputeEvidence}
            setEvidenceReference={setDisputeEvidence}
            decision={decision}
            setDecision={setDecision}
            buyerAllocation={buyerAllocation}
            setBuyerAllocation={setBuyerAllocation}
            sellerAllocation={sellerAllocation}
            setSellerAllocation={setSellerAllocation}
            pending={pending}
            onEvidence={(event) => submitEvidence(event, disputeQuery.data!.id)}
            onDecision={(event) => submitDecision(event, disputeQuery.data!)}
          />
        ) : null}
        {disputeQuery.isError ? (
          <InlineError error={disputeQuery.error} retry={() => void disputeQuery.refetch()} />
        ) : null}
      </div>

      <TransactionConfirmationForm
        token={token}
        contract={contract}
        pending={pending}
        operation={operation}
        setOperation={setOperation}
        signature={signature}
        setSignature={setSignature}
        escrowPda={escrowPda}
        setEscrowPda={setEscrowPda}
        confirm={(payload) =>
          void perform(
            () => confirmTransaction(token, contract.id, payload),
            (result) => {
              setSignature("");
              return t(
                `The API verified the ${payload.operation} transaction. Contract status: ${result.status}.`,
                `L’API a vérifié la transaction ${payload.operation}. État du contrat : ${result.status}.`,
              );
            },
          )
        }
      />

      <section className="mt-6">
        <SectionTitle>{t("API event history", "Historique des événements API")}</SectionTitle>
        {contract.events.length ? (
          <ol className="space-y-2">
            {contract.events.map((event, index) => (
              <li
                key={event.id ?? `${event.action}-${index}`}
                className="rounded-lg border border-border px-3 py-2 text-sm"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-semibold">{event.action ?? t("Event", "Événement")}</span>
                  {event.createdAt ? (
                    <time className="text-xs text-muted-foreground">
                      {new Date(event.createdAt).toLocaleString()}
                    </time>
                  ) : null}
                </div>
                {event.actorWallet ? (
                  <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">
                    {event.actorWallet}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("No API events returned.", "Aucun événement API renvoyé.")}
          </p>
        )}
      </section>

      <section className="mt-6">
        <SectionTitle>
          {t("Recorded contract evidence", "Preuves enregistrées au contrat")}
        </SectionTitle>
        {contract.evidence.length ? (
          <EvidenceList evidence={contract.evidence} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("No evidence returned.", "Aucune preuve renvoyée.")}
          </p>
        )}
      </section>
    </Card>
  );
}

function DisputeWorkspace({
  dispute,
  contract,
  walletAddress,
  token,
  evidenceType,
  setEvidenceType,
  evidenceReference,
  setEvidenceReference,
  decision,
  setDecision,
  buyerAllocation,
  setBuyerAllocation,
  sellerAllocation,
  setSellerAllocation,
  pending,
  onEvidence,
  onDecision,
}: {
  dispute: ApiDispute & { evidence: ApiEvidence[] };
  contract: ApiContract;
  walletAddress: string;
  token: string;
  evidenceType: ApiEvidence["type"];
  setEvidenceType: (type: ApiEvidence["type"]) => void;
  evidenceReference: string;
  setEvidenceReference: (value: string) => void;
  decision: "release" | "refund" | "partial";
  setDecision: (value: "release" | "refund" | "partial") => void;
  buyerAllocation: string;
  setBuyerAllocation: (value: string) => void;
  sellerAllocation: string;
  setSellerAllocation: (value: string) => void;
  pending: boolean;
  onEvidence: (event: FormEvent<HTMLFormElement>) => void;
  onDecision: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const isArbitrator = dispute.assignedArbitrator === walletAddress;
  return (
    <div className="space-y-3 rounded-xl border border-border p-4">
      <div>
        <p className="font-semibold">
          {t("Dispute", "Litige")} · {dispute.status}
        </p>
        <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{dispute.id}</p>
        <p className="mt-2 text-sm">{dispute.reason}</p>
        <Data
          label={t("Assigned arbitrator", "Arbitre désigné")}
          value={dispute.assignedArbitrator ?? t("Not configured", "Non configuré")}
          mono
        />
      </div>
      {dispute.evidence?.length ? <EvidenceList evidence={dispute.evidence} /> : null}
      {dispute.status === "OPEN" && !isArbitrator ? (
        <EvidenceForm
          title={t("Submit dispute evidence", "Soumettre une preuve au litige")}
          description={t(
            "This endpoint records evidence only; it does not change the on-chain escrow state.",
            "Cet endpoint enregistre uniquement une preuve ; il ne modifie pas l’état on-chain de l’escrow.",
          )}
          type={evidenceType}
          setType={setEvidenceType}
          reference={evidenceReference}
          setReference={setEvidenceReference}
          pending={pending}
          onSubmit={onEvidence}
        />
      ) : null}
      {dispute.status === "OPEN" && isArbitrator ? (
        <form className="space-y-3 rounded-lg border border-border p-3" onSubmit={onDecision}>
          <div>
            <p className="font-semibold">
              {t("Record arbitrator decision", "Enregistrer la décision de l’arbitre")}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t(
                "Only the assigned arbitrator wallet can submit this. The decision does not transfer funds until the on-chain decide transaction is confirmed.",
                "Seul le wallet de l’arbitre désigné peut soumettre cette décision. Elle ne transfère aucun fonds avant confirmation de la transaction on-chain decide.",
              )}
            </p>
          </div>
          <select
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={decision}
            onChange={(event) => setDecision(event.target.value as typeof decision)}
          >
            <option value="release">
              {t("Release allocation to seller", "Attribuer au vendeur")}
            </option>
            <option value="refund">
              {t("Refund allocation to buyer", "Attribuer à l’acheteur")}
            </option>
            <option value="partial">{t("Partial allocation", "Allocation partielle")}</option>
          </select>
          {decision === "partial" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label={t("Buyer amount (minor units)", "Montant acheteur (unités minimales)")}
                value={buyerAllocation}
                onChange={setBuyerAllocation}
                inputMode="numeric"
                pattern="0|[1-9][0-9]*"
                required
              />
              <Field
                label={t("Seller amount (minor units)", "Montant vendeur (unités minimales)")}
                value={sellerAllocation}
                onChange={setSellerAllocation}
                inputMode="numeric"
                pattern="0|[1-9][0-9]*"
                required
              />
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {t("Contract total", "Total du contrat")}: {contract.amountMinor}{" "}
            {t("minor units", "unités minimales")}
          </p>
          <Button type="submit" disabled={pending}>
            {t("Record decision", "Enregistrer la décision")}
          </Button>
        </form>
      ) : null}
      {dispute.status === "DECIDED" ? (
        <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
          {t(
            "The decision is recorded. Confirm its on-chain decide transaction, then each beneficiary must submit and confirm their own claim.",
            "La décision est enregistrée. Confirmez sa transaction on-chain decide, puis chaque bénéficiaire doit soumettre et confirmer son propre claim.",
          )}
        </p>
      ) : null}
    </div>
  );
}

function EvidenceForm({
  title,
  description,
  type,
  setType,
  reference,
  setReference,
  pending,
  onSubmit,
}: {
  title: string;
  description: string;
  type: ApiEvidence["type"];
  setType: (type: ApiEvidence["type"]) => void;
  reference: string;
  setReference: (value: string) => void;
  pending: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form className="space-y-3 rounded-xl border border-border p-4" onSubmit={onSubmit}>
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
        <select
          aria-label={t("Evidence type", "Type de preuve")}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          value={type}
          onChange={(event) => setType(event.target.value as ApiEvidence["type"])}
        >
          <option value="url">URL</option>
          <option value="hash">Hash</option>
          <option value="document">{t("Document reference", "Référence de document")}</option>
        </select>
        <Input
          value={reference}
          onChange={(event) => setReference(event.target.value)}
          maxLength={2048}
          required
          placeholder={t(
            "https:// or ipfs:// reference, hash, or document reference",
            "Référence https:// ou ipfs://, hash ou référence de document",
          )}
        />
      </div>
      <Button type="submit" variant="outline" disabled={pending}>
        <FilePlus2 />
        {t("Record evidence", "Enregistrer la preuve")}
      </Button>
    </form>
  );
}

function TransactionConfirmationForm({
  token,
  contract,
  pending,
  operation,
  setOperation,
  signature,
  setSignature,
  escrowPda,
  setEscrowPda,
  confirm,
}: {
  token: string;
  contract: ApiContract;
  pending: boolean;
  operation: TransactionOperation;
  setOperation: (operation: TransactionOperation) => void;
  signature: string;
  setSignature: (value: string) => void;
  escrowPda: string;
  setEscrowPda: (value: string) => void;
  confirm: (input: {
    signature: string;
    operation: TransactionOperation;
    escrowPda?: string;
  }) => void;
}) {
  return (
    <section className="mt-6 space-y-3 rounded-xl border border-border bg-muted/30 p-4">
      <div className="flex items-start gap-2">
        <CircleHelp className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <h3 className="font-semibold">
            {t(
              "Confirm an already-submitted transaction",
              "Confirmer une transaction déjà soumise",
            )}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {t(
              "This API verifies a Devnet signature; it never creates, signs, or submits a transaction. Claims use this same endpoint with operation claim; each beneficiary must submit their own transaction.",
              "Cette API vérifie une signature Devnet ; elle ne crée, ne signe et ne soumet aucune transaction. Les claims utilisent ce même endpoint avec l’opération claim ; chaque bénéficiaire doit soumettre sa propre transaction.",
            )}
          </p>
        </div>
      </div>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          confirm({
            signature: signature.trim(),
            operation,
            ...(escrowPda.trim() ? { escrowPda: escrowPda.trim() } : {}),
          });
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="transaction-operation">
            {t("Verified operation", "Opération à vérifier")}
          </Label>
          <select
            id="transaction-operation"
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={operation}
            onChange={(event) => setOperation(event.target.value as TransactionOperation)}
          >
            {OPERATIONS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
        <Field
          label={t("Solana transaction signature", "Signature de transaction Solana")}
          value={signature}
          onChange={setSignature}
          minLength={64}
          maxLength={96}
          pattern="[1-9A-HJ-NP-Za-km-z]+"
          required
        />
        <Field
          label={t("Escrow PDA (when required)", "PDA escrow (si requis)")}
          value={escrowPda}
          onChange={setEscrowPda}
          minLength={32}
          maxLength={44}
        />
        <div className="flex items-end">
          <Button
            type="submit"
            variant="outline"
            disabled={pending || !signature.trim()}
            className="w-full"
          >
            {pending ? <Loader2 className="animate-spin" /> : <Check />}
            {t("Ask API to verify", "Demander la vérification API")}
          </Button>
        </div>
      </form>
      {contract.escrowPda ? (
        <p className="break-all text-[11px] text-muted-foreground">
          {t("API escrow PDA", "PDA escrow API")}: {contract.escrowPda}
        </p>
      ) : null}
    </section>
  );
}

function FundingIntentCard({ intent }: { intent: FundingIntent }) {
  return (
    <Card className="border-dashed p-4">
      <p className="font-semibold">
        {t("Funding parameters returned by API", "Paramètres de financement renvoyés par l’API")}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{intent.note}</p>
      <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        <Data label="Program ID" value={intent.programId} mono />
        <Data label="Escrow PDA" value={intent.escrowPda} mono />
        <Data label="Escrow token account" value={intent.escrowTokenAccount} mono />
        <Data label="Depositor token account" value={intent.depositorTokenAccount} mono />
        <Data
          label={t("Required instructions", "Instructions requises")}
          value={intent.requiredInstructions.join(", ")}
        />
        <Data
          label={t("Amount (minor units)", "Montant (unités minimales)")}
          value={intent.amountMinor}
        />
      </dl>
      <p className="mt-3 text-xs font-semibold text-warning-text">
        {t(
          "Transaction construction and wallet submission are not implemented in this frontend.",
          "La construction de transaction et sa soumission par wallet ne sont pas implémentées dans ce frontend.",
        )}
      </p>
    </Card>
  );
}

function EvidenceList({ evidence }: { evidence: ApiEvidence[] }) {
  return (
    <ul className="space-y-2">
      {evidence.map((item, index) => (
        <li
          key={item.id ?? `${item.type}-${index}`}
          className="break-all rounded-lg border border-border px-3 py-2 text-xs"
        >
          <span className="font-semibold uppercase">{item.type}</span>
          <span className="ml-2">{item.storageReference}</span>
          {item.contentHash ? (
            <span className="mt-1 block font-mono text-muted-foreground">{item.contentHash}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function Data({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className={`mt-0.5 break-all ${mono ? "font-mono text-[11px]" : "text-sm font-medium"}`}>
        {value}
      </dd>
    </div>
  );
}

function ActionCard({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border p-4">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

function ErrorCard({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Card className="p-5">
      <InlineError error={error} retry={retry} />
    </Card>
  );
}

function InlineError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm text-danger-text"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <p>{messageOf(error)}</p>
        <Button className="mt-2" size="sm" variant="outline" onClick={retry}>
          <RefreshCw />
          {t("Retry", "Réessayer")}
        </Button>
      </div>
    </div>
  );
}
