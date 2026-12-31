# Gap risk calculator page (`/gap-risk-calculator`)

## Context

Trading Lenz needs a free public page that shows swing traders what they really lose when a stock opens past their stop, and how many shares survive that gap. It should bring in search visitors and send them to `/sign-up`. Source spec: `C:\Users\Lonilon\Downloads\gap-earnings-stop-calculator-spec.md`.

Repo: `D:\claude apps and websites\trading-lenz\main-app`. Next.js App Router. Nothing is pushed or deployed without your OK.

## Where the spec clashes with the site

| Spec | What the site does | Plan |
|---|---|---|
| Page views and events, but no database changes | The page-view function has a fixed list of pages. The events endpoint refuses signed-out visitors | **You chose:** one small migration, which you run by hand |
| `tool_used` / `tool_cta_clicked` with properties | No other tool sends events, so there are no names to match. Public counting stores only a daily total | Three anonymous totals: used, sign-up click (results), sign-up click (footer). Direction, gap size and "reaches stop" are **not** recorded |
| Prices, shares and account start empty | Other calculators start with an example | **You chose:** filled in: entry $50, stop $48, price now $49, 125 shares, $25,000 |
| Example says "3% of your account" | The exact figure is 2.95% | Show 2.95%, so it doesn't look like it hit the 3% limit |
| `lib/gapRisk.ts` | Math lives in `src/lib/<tool>/calculate.ts` | `src/lib/gap-risk/calculate.ts` |
| "More free tools" row on the other pages | The row shows only the first three tools in the list | Put this tool third. The pre-trade checklist drops out of that row on most pages, but stays in the footer and on `/free-tools` |

**Earnings sentence:** it can stay. The app has notes and your own mistake tags, and the free Mistakes panel compares tagged trades with all others (it needs 5 trades with R on each side). The wording will say you tag the trades yourself.

## Steps

1. **Branch.** Fetch, then create `feat/gap-risk-calculator` from `origin/main` in `main-app` (local `main` is 11 commits behind). Leave the untracked `TRADING_LENZ_OVERVIEW.md` alone. Save this plan as `docs/gap-risk-calculator-plan.md`. Read the relevant guides in `node_modules/next/dist/docs/`, as `AGENTS.md` requires.

2. **Math:** `src/lib/gap-risk/calculate.ts` and `calculate.test.ts`, pure, using the spec's formulas.
   - Reuse the `Direction` type, and the rounding guard idea, from `src/lib/position-size/calculate.ts` (a bare floor can come out one share short).
   - Return either a plain-words error tied to its field, or the full result including the gap table.
   - A blank "Price now" means the entry price. Round to cents before rounding to whole dollars, so the example reads $738 and not $737.

3. **Page:** `src/app/gap-risk-calculator/page.tsx` (server-rendered text) and `calculator.tsx` (the only browser code).
   - Reuse `calculator-fields.tsx` and `free-tools.tsx` from `src/components/landing/` for fields, hero, CTA, "More free tools", metadata and structured data.
   - Extend `NumberField` with optional helper text and an inline error. Existing pages keep their look.
   - Outputs in spec order: headline, results, safe position size, gap table with over-limit rows marked in words as well as colour, stop-limit warning.
   - "Result cards" follow the site's flat, ruled style, because `docs/design-audit.md` rules out boxed cards.
   - Title, H1, description (154 characters), H2s and CTA text exactly as in the spec, plus up to 4 FAQs and the "not financial advice" line.
   - Add a `breadcrumbJsonLd` helper next to the existing structured-data helpers.

4. **Links.** Add one entry to `src/lib/free-tools.ts`. That covers `/free-tools`, the sitemap, public access and the "More free tools" row. Add one linking sentence each to `/where-to-put-your-stop-loss` and `/position-size-calculator`.

5. **Tracking.**
   - `supabase/migrations/0088_gap_risk_calculator_counts.sql` (recheck the number first): same `record_public_view` function with four more allowed keys, still callable by the server only. Regenerate `supabase/dev/schema.sql` with `npm run dev-schema`.
   - Add the same keys to `src/app/api/analytics/public-view/route.ts` and its test.
   - Page view: the existing `PublicViewBeacon`. "Used" fires once per visit, after the visitor changes something and a valid result shows, not for the prefilled example.
   - Add one sentence to `/privacy` and `/cookies`, which today say only the home and pricing pages are counted.
   - These numbers won't appear on the admin page, whose chart counts only `/`. I'll give you a short SQL query.

## Tests and checks

- **Unit:** every case the spec lists, plus the worked example ($44.10 open, $737.50, 2.95R, 127 and 125 shares).
- **Browser:** extend `e2e/free-tools.spec.ts`: the H1, a result for the example, a wrong-side stop error, a short trade, the breadcrumb and FAQ data, and the sitemap entry. The existing loops already check every tool page signed in, signed out and at phone width.
- **Full run:** unit tests, lint, type check and security tests side by side, then the full browser suite, then a production build. The browser suite runs one test at a time because it shares one database.
- **Screenshots:** phone and desktop, light and dark, using `npm run dev:devdb`, never the live database.

**Needed from you:** the browser tests use the DEV Supabase project, which pauses when idle. If it is paused, you'll need to press Restore.

## When it's ready

I'll commit on the branch and send the report the spec asks for. After you approve, run migration 0088 in Supabase and then deploy. If the deploy goes first, the page still works and only the counts are missed.

Not touched: payments, paid-plan logic, emails and sign-in.
