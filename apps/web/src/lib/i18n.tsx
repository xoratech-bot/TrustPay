import { Fragment, createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * Two-language UI: English (default) and French.
 * Strings are written inline as t("English", "Français"). The active language lives at module
 * level so plain functions (formatters, demo store) can use it; the provider remounts the tree
 * on change so every string re-renders.
 */
export type Lang = "en" | "fr";
const STORAGE_KEY = "trustpay-lang";
let active: Lang = "en";

export const getLang = (): Lang => active;
export const locale = (): string => (active === "fr" ? "fr-FR" : "en-US");
export function t(en: string, fr: string): string {
  return active === "fr" ? fr : en;
}

interface I18nCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
}
const Ctx = createContext<I18nCtx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "fr") {
      active = "fr";
      setLangState("fr");
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    localStorage.setItem(STORAGE_KEY, l);
    active = l;
    setLangState(l);
  }, []);

  return (
    <Ctx.Provider value={{ lang, setLang }}>
      <Fragment key={lang}>{children}</Fragment>
    </Ctx.Provider>
  );
}

export function useI18n() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n must be used inside I18nProvider");
  return v;
}
