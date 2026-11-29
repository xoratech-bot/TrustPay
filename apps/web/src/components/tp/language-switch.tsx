import { Languages } from "lucide-react";
import { useI18n, t, type Lang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const OPTIONS: { value: Lang; label: string; name: string }[] = [
  { value: "en", label: "EN", name: "English" },
  { value: "fr", label: "FR", name: "Français" },
];

/** Segmented control: English / Français. */
export function LanguageSwitch({
  showNames = true,
  className,
}: {
  showNames?: boolean;
  className?: string;
}) {
  const { lang, setLang } = useI18n();
  return (
    <div
      role="radiogroup"
      aria-label={t("Interface language", "Langue de l'interface")}
      className={cn("inline-flex rounded-xl border border-border bg-muted p-1", className)}
    >
      {OPTIONS.map((o) => {
        const active = lang === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={o.name}
            lang={o.value}
            onClick={() => setLang(o.value)}
            className={cn(
              "inline-flex items-center rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors duration-200",
              active
                ? "bg-card text-foreground shadow-card"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {showNames ? o.name : o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Compact one-tap toggle showing the language you would switch to. */
export function LanguageToggleButton({ className }: { className?: string }) {
  const { lang, setLang } = useI18n();
  const next: Lang = lang === "en" ? "fr" : "en";
  return (
    <button
      type="button"
      onClick={() => setLang(next)}
      lang={next}
      aria-label={next === "fr" ? "Passer en français" : "Switch to English"}
      className={cn(
        "inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 text-xs font-bold text-foreground transition-colors hover:bg-muted",
        className,
      )}
    >
      <Languages className="size-4" aria-hidden="true" />
      {next.toUpperCase()}
    </button>
  );
}
