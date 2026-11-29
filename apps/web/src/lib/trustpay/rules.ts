import type { Contract, ContractStatus, Perspective } from "./types";

/**
 * Which actions each perspective may take for a given status.
 * Mirrors the lifecycle in the MAURA documentation (section 6). Forbidden actions
 * are never rendered as enabled buttons.
 */
export type ContractAction =
  | "SEND_FOR_ACCEPTANCE"
  | "ACCEPT"
  | "FUND"
  | "START"
  | "SUBMIT_DELIVERY"
  | "CONFIRM_COMPLETION"
  | "OPEN_DISPUTE"
  | "ADD_EVIDENCE"
  | "DECIDE"
  | "CANCEL";

export const LOCKED_STATUSES: ContractStatus[] = ["FUNDED", "IN_PROGRESS", "DELIVERED", "DISPUTED"];
export const CLOSED_STATUSES: ContractStatus[] = ["RELEASED", "REFUNDED", "EXPIRED", "CANCELLED"];

export function hasAccepted(contract: Contract, wallet: string): boolean {
  return contract.acceptances.some(
    (a) => a.partyWallet === wallet && a.acceptedVersion === contract.version,
  );
}

export function allowedActions(contract: Contract, who: Perspective): ContractAction[] {
  const s = contract.status;
  if (who === "arbitrator") {
    return s === "DISPUTED" && contract.dispute?.status !== "DECIDED" ? ["DECIDE"] : [];
  }
  const isCreator = contract.creatorRole === who;
  const myWallet = who === "buyer" ? contract.buyer.walletAddress : contract.seller.walletAddress;
  const actions: ContractAction[] = [];
  switch (s) {
    case "DRAFT":
      if (isCreator) actions.push("SEND_FOR_ACCEPTANCE", "CANCEL");
      break;
    case "PENDING_ACCEPTANCE":
      if (!hasAccepted(contract, myWallet)) actions.push("ACCEPT");
      if (isCreator) actions.push("CANCEL");
      break;
    case "ACCEPTED":
      if (who === "buyer") actions.push("FUND");
      break;
    case "FUNDED":
      if (who === "seller") actions.push("START", "SUBMIT_DELIVERY");
      if (who === "buyer") actions.push("OPEN_DISPUTE");
      break;
    case "IN_PROGRESS":
      if (who === "seller") actions.push("SUBMIT_DELIVERY");
      if (who === "buyer") actions.push("OPEN_DISPUTE");
      break;
    case "DELIVERED":
      if (who === "buyer") actions.push("CONFIRM_COMPLETION", "OPEN_DISPUTE");
      break;
    case "DISPUTED":
      if (contract.dispute?.status !== "DECIDED") actions.push("ADD_EVIDENCE");
      break;
    default:
      break;
  }
  return actions;
}

/** Status reached after an action. Release/refund can only happen once: closed statuses never move. */
export function nextStatus(
  contract: Contract,
  action: ContractAction,
  bothAccepted = false,
): ContractStatus {
  if (CLOSED_STATUSES.includes(contract.status)) {
    throw new Error("Ce contrat est clôturé : aucun mouvement de fonds n'est possible.");
  }
  switch (action) {
    case "SEND_FOR_ACCEPTANCE":
      return "PENDING_ACCEPTANCE";
    case "ACCEPT":
      return bothAccepted ? "ACCEPTED" : "PENDING_ACCEPTANCE";
    case "FUND":
      return "FUNDED";
    case "START":
      return "IN_PROGRESS";
    case "SUBMIT_DELIVERY":
      return "DELIVERED";
    case "CONFIRM_COMPLETION":
      return "RELEASED";
    case "OPEN_DISPUTE":
      return "DISPUTED";
    case "CANCEL":
      return "CANCELLED";
    default:
      return contract.status;
  }
}
