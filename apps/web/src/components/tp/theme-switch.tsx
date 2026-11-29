import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type ThemeChoice } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

const getOptions = (): { value: ThemeChoice; label: string; icon: typeof Sun }[] => [
  { value: "light", label: t("Light", "Clair"), icon: Sun },
  { value: "dark", label: t("Dark", "Sombre"), icon: Moon },
  { value: "system", label: t("System", "Système"), icon: Monitor },
];

/** Segmented control: light / dark / system. */
export function ThemeSwitch({
  showLabels = true,
  className,
}: {
  showLabels?: boolean;
  className?: string;
}) {
  const { choice, setChoice } = useTheme();
  return (
    <div
      role="radiogroup"
      aria-label={t("Interface theme", "Thème de l'interface")}
      className={cn("inline-flex rounded-xl border border-border bg-muted p-1", className)}
    >
      {getOptions().map((o) => {
        const active = choice === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={o.label}
            onClick={() => setChoice(o.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors duration-200",
              active
                ? "bg-card text-foreground shadow-card"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <o.icon className="size-4" aria-hidden="true" />
            {showLabels ? o.label : null}
          </button>
        );
      })}
    </div>
  );
}

/** Compact one-tap toggle between light and dark. */
export function ThemeToggleButton({ className }: { className?: string }) {
  const { resolved, setChoice } = useTheme();
  const next = resolved === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => setChoice(next)}
      aria-label={
        resolved === "dark"
          ? t("Switch to light theme", "Passer au thème clair")
          : t("Switch to dark theme", "Passer au thème sombre")
      }
      className={cn(
        "inline-flex size-10 items-center justify-center rounded-xl border border-border bg-card text-foreground transition-colors hover:bg-muted",
        className,
      )}
    >
      {resolved === "dark" ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </button>
  );
}
