import { describe, expect, it } from "vitest";
import { formatAmount, parseAmountToMinor, sumMinor } from "@/lib/trustpay/format";
import { allowedActions, nextStatus } from "@/lib/trustpay/rules";
import { SEED_CONTRACTS } from "@/lib/trustpay/mock-data";
import type { Contract } from "@/lib/trustpay/types";

const byStatus = (s: Contract["status"]) => SEED_CONTRACTS.find((c) => c.status === s)!;

describe("amounts are integer minor units, never floats", () => {
  it("parses French input into minor units", () => {
    expect(parseAmountToMinor("4 250,00", 6)).toBe("4250000000");
    expect(parseAmountToMinor("0,1", 6)).toBe("100000");
    expect(parseAmountToMinor("4,250.00", 6)).toBe("4250000000");
  });
  it("rejects zero, negatives and too many decimals", () => {
    expect(parseAmountToMinor("0", 6)).toBeNull();
    expect(parseAmountToMinor("-5", 6)).toBeNull();
    expect(parseAmountToMinor("1,1234567", 6)).toBeNull();
  });
  it("formats and sums without precision loss", () => {
    expect(formatAmount("4250000000", 6, "fr")).toBe("4\u202f250,00");
    expect(formatAmount("4250000000", 6, "en")).toBe("4,250.00");
    expect(sumMinor(["4250000000", "2800000000", "1530000000"])).toBe("8580000000");
  });
});

describe("lifecycle permissions", () => {
  it("only the buyer can fund an accepted contract", () => {
    expect(allowedActions(byStatus("ACCEPTED"), "buyer")).toContain("FUND");
    expect(allowedActions(byStatus("ACCEPTED"), "seller")).not.toContain("FUND");
  });
  it("only the buyer confirms completion of a delivery", () => {
    expect(allowedActions(byStatus("DELIVERED"), "buyer")).toContain("CONFIRM_COMPLETION");
    expect(allowedActions(byStatus("DELIVERED"), "seller")).not.toContain("CONFIRM_COMPLETION");
  });
  it("a disputed contract cannot be released by either party; only the arbitrator decides", () => {
    const d = byStatus("DISPUTED");
    expect(allowedActions(d, "buyer")).not.toContain("CONFIRM_COMPLETION");
    expect(allowedActions(d, "seller")).not.toContain("CONFIRM_COMPLETION");
    expect(allowedActions(d, "arbitrator")).toEqual(["DECIDE"]);
  });
  it("released funds can never move again", () => {
    expect(() => nextStatus(byStatus("RELEASED"), "CONFIRM_COMPLETION")).toThrow();
  });
});
