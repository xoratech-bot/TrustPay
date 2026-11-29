import { createContext, useContext } from "react";

/**
 * Two-language UI: English (default) and French.
 * Strings are written inline as t("English", "Français"). The active language lives at module
 * level so plain functions (formatters, demo store) can use it; the provider remounts the tree
 * on change so every string re-renders.
 */
export type Lang = "en" | "fr";
export const STORAGE_KEY = "trustpay-lang";
let active: Lang = "en";

export const getLang = (): Lang => active;
export const locale = (): string => (active === "fr" ? "fr-FR" : "en-US");
export function setActiveLang(lang: Lang): void {
  active = lang;
}

export function t(en: string, fr: string): string {
  return active === "fr" ? fr : en;
}

export interface I18nCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
}
export const Ctx = createContext<I18nCtx | null>(null);

export function useI18n() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n must be used inside I18nProvider");
  return v;
}
