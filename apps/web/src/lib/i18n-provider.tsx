import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import { Ctx, setActiveLang, STORAGE_KEY, type Lang } from "./i18n";

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "fr") {
      setActiveLang("fr");
      setLangState("fr");
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    localStorage.setItem(STORAGE_KEY, l);
    setActiveLang(l);
    setLangState(l);
  }, []);

  return (
    <Ctx.Provider value={{ lang, setLang }}>
      <Fragment key={lang}>{children}</Fragment>
    </Ctx.Provider>
  );
}
