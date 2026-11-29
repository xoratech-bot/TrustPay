/** Formatting helpers. Amounts stay as integer strings and use BigInt — never floats. */
import { getLang, locale, type Lang } from "@/lib/i18n";

export function formatAmount(
  amountMinor: string,
  decimals: number,
  lang: Lang = getLang(),
): string {
  const negative = amountMinor.startsWith("-");
  const digits = (negative ? amountMinor.slice(1) : amountMinor).replace(/^0+(?=\d)/, "");
  const padded = digits.padStart(decimals + 1, "0");
  const whole = padded.slice(0, padded.length - decimals);
  const frac = padded
    .slice(padded.length - decimals)
    .slice(0, 2)
    .padEnd(2, "0");
  const group = lang === "fr" ? "\u202f" : ",";
  const dec = lang === "fr" ? "," : ".";
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  return `${negative ? "-" : ""}${grouped}${dec}${frac}`;
}

/** Splits a formatted amount into whole and decimal parts for the large display style. */
export function splitAmount(
  amountMinor: string,
  decimals: number,
): { whole: string; frac: string } {
  const lang = getLang();
  const [whole = "0", frac = "00"] = formatAmount(amountMinor, decimals, lang).split(
    lang === "fr" ? "," : ".",
  );
  return { whole, frac };
}

/**
 * Parses user input ("4 250,00", "4250.5") into integer minor units.
 * Returns null when the input is not a valid positive amount.
 */
export function parseAmountToMinor(input: string, decimals: number): string | null {
  // Accepts "4 250,00" (French) and "4,250.00" / "4250.5" (English).
  let cleaned = input.replace(/[\s\u202f\u00a0]/g, "");
  cleaned = cleaned.includes(".") ? cleaned.replace(/,/g, "") : cleaned.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const [whole = "0", frac = ""] = cleaned.split(".");
  if (frac.length > decimals) return null;
  const minor = BigInt(whole + frac.padEnd(decimals, "0"));
  if (minor <= 0n) return null;
  return minor.toString();
}

export function sumMinor(values: string[]): string {
  return values.reduce((acc, v) => acc + BigInt(v), 0n).toString();
}

export function shortAddress(address: string, head = 4, tail = 4): string {
  if (address.length <= head + tail + 1) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

const fmt = (iso: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale(), { timeZone: "UTC", ...o }).format(new Date(iso));

export const formatDate = (iso: string) =>
  fmt(iso, { day: "2-digit", month: "short", year: "numeric" });
export const formatShortDate = (iso: string) => fmt(iso, { day: "2-digit", month: "short" });
export const formatDateTime = (iso: string) =>
  fmt(iso, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export function daysUntil(iso: string, now: Date = new Date()): number {
  return Math.ceil((new Date(iso).getTime() - now.getTime()) / 86_400_000);
}
