<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## TrustPay frontend rules
- Design tokens live only in src/styles.css (Trust & Clarity palette from the art direction PDF); components use semantic classes, never raw colors. Why: both themes must stay identical in structure.
- Theme: `ThemeProvider` in src/lib/theme.tsx (light/dark/system, localStorage) plus an inline head script to avoid a flash. Why: user choice with system fallback.
- Data goes through src/lib/trustpay/store.ts (`demoApi`) until the backend /api/v1 is reachable; swap that module for a real client rather than calling fetch in pages. Why: one place to plug the OpenAPI contract.
- Lifecycle permissions live in src/lib/trustpay/rules.ts and are unit-tested; UI only renders actions returned by `allowedActions`. Why: forbidden actions must be hidden or blocked.
- Anything simulated (balances, signatures, PDAs, releases) must carry `DemoTag` or explicit "simulé" copy. Why: never present a fake payment as real.
- Amounts are integer minor-unit strings handled with BigInt. Statuses use only the canonical backend enum. No emojis in UI copy.
- i18n: English is the default UI language, French the option. Strings are inline `t("English", "Français")` from src/lib/i18n.tsx, called at render/call time only (never module scope); `I18nProvider` remounts the tree on change; formatters use `locale()`. Seed demo data is English only. Why: two languages with no key files to drift.
