"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Check } from "lucide-react";
import { ProductShotFrame } from "@/components/landing/ProductShotFrame";
import { SectionHeadline } from "@/components/landing/v2/SectionHeadline";
import {
  REVIEW_BREAKDOWN,
  REVIEW_SCORE,
  TOUR_TABS,
  type TourTab,
  type TourVisual,
} from "@/components/landing/v2/tour-content";
import { Num } from "@/components/ui/Num";

// The tabbed tour (Phase 3B of docs/design-audit.md), in place of the three
// feature stories, the Find My Edge plate and "Three jobs a plain record
// leaves to you" -- every point those made is in one of these tabs, and
// the paid ones say so. Copy lives in tour-content.ts.
//
// ARIA tab pattern with automatic activation: ArrowLeft/Right move focus and
// selection together (wrapping), Home/End jump to the ends, and only the
// selected tab is in the Tab order, so Tab goes from it into its panel.
//
// All five panels are in the server HTML and share one grid cell. The
// inactive ones are invisible and inert rather than display:none, so the cell
// is always as tall as the tallest panel and switching tabs never moves the
// page under the reader. Nothing rotates on its own: a panel that changed
// while someone read it is what WCAG 2.2.2 rules out, and here there is no
// reason to take that on.

const SHOT_SIZES = "(max-width: 1024px) 100vw, 660px";

// The spec's kept caption. All three screenshots come from the demo account
// (scripts/capture-marketing-shots.mjs signs in as demo@tradinglens.app, on the
// DEV project with --dev; the seed script builds the same journal there).
const DEMO_CAPTION =
  "Captured from the app. Figures come from the demo account, so they are seeded rather than anyone’s real trading history.";

// Only the confirmed routes -- see "Facts Alon supplies" in the spec.
const IMPORT_ROUTES: { label: string; value: string; note: string }[] = [
  { label: "Screenshot import", value: "Interactive Brokers · stocks", note: "Confirmed" },
  { label: "Manual entry", value: "Any broker or market", note: "Saves as you type" },
  // api/trades/export sends every trade (optionally one folder's). Not "your
  // whole journal": goals, notes pages and the rest aren't in it.
  { label: "Export", value: "Excel (XLSX)", note: "Every trade" },
];

function ImportCard() {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-subtle dark:bg-card sm:p-6">
      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Ways in, and out</p>
      <dl className="mt-4 flex flex-col">
        {IMPORT_ROUTES.map((route) => (
          <div
            key={route.label}
            className="grid gap-x-4 gap-y-0.5 border-t border-zinc-200 py-4 last:pb-0 dark:border-subtle sm:grid-cols-[10rem_1fr_auto]"
          >
            <dt className="text-sm text-zinc-500 dark:text-zinc-400">{route.label}</dt>
            <dd className="font-medium text-zinc-900 dark:text-zinc-50">{route.value}</dd>
            <dd className="text-sm text-zinc-500 dark:text-zinc-400">{route.note}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ReviewCard() {
  return (
    <figure className="m-0">
      <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-subtle dark:bg-card sm:p-6">
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">AI trade review</p>
        <div className="mt-4 flex flex-col gap-6 sm:flex-row sm:items-start sm:gap-10">
          <p className="shrink-0 text-zinc-900 dark:text-zinc-50">
            <Num className="text-5xl font-semibold leading-none">{REVIEW_SCORE}</Num>
            <span className="mt-2 block text-sm text-zinc-500 dark:text-zinc-400">out of 100, on execution</span>
          </p>
          <dl className="grid min-w-0 flex-1 gap-x-8 gap-y-2.5 text-sm sm:grid-cols-2">
            {REVIEW_BREAKDOWN.map(([label, value]) => (
              <div key={label} className="flex items-center gap-3">
                <dt className="w-20 shrink-0 text-zinc-500 dark:text-zinc-400">{label}</dt>
                <dd aria-hidden className="h-1 flex-1 bg-zinc-200 dark:bg-zinc-800">
                  <div className="h-full bg-zinc-500 dark:bg-zinc-400" style={{ width: `${value}%` }} />
                </dd>
                <dd className="w-6 shrink-0 text-right text-zinc-900 dark:text-zinc-100">
                  <Num>{value}</Num>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <figcaption className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">Sample review</figcaption>
    </figure>
  );
}

function Visual({ kind }: { kind: TourVisual }) {
  switch (kind) {
    case "rules":
      return (
        <div className="flex flex-col gap-4">
          <ProductShotFrame
            src="/screenshots/plan.png"
            alt="The Plan Adherence panel on a closed trade: the Opening Range Breakout strategy scored 4 of 5, with the risk rule marked broken because 1.6 percent was risked against a 1 percent limit."
            width={1908}
            height={720}
            sizes={SHOT_SIZES}
          />
          {/* Cropped to its first rows with a fade. Whole, this tab stood
              ~300px taller than the others, and since every panel shares the
              tallest one's height, each other tab sat in a mostly empty box. */}
          <div className="max-h-64 overflow-hidden rounded-xl [mask-image:linear-gradient(to_bottom,black_65%,transparent)]">
            <ProductShotFrame
              src="/screenshots/mistakes.png"
              alt="The Mistakes panel: recurring errors across 324 closed trades, each showing expectancy with that mistake against every other trade."
              width={1992}
              height={1353}
              sizes={SHOT_SIZES}
            />
          </div>
          <p className="-mt-1 text-sm text-zinc-500 dark:text-zinc-400">{DEMO_CAPTION}</p>
        </div>
      );
    case "excursion":
      return (
        <ProductShotFrame
          src="/screenshots/excursion.png"
          alt="The MAE and MFE panel: average adverse excursion of −2.45 percent and average favourable excursion of +3.47 percent across 141 measured trades, then the same figures for winners alone."
          width={1992}
          height={1056}
          sizes={SHOT_SIZES}
          caption={DEMO_CAPTION}
        />
      );
    case "edge":
      return (
        <ProductShotFrame
          src="/screenshots/edge.png"
          alt="The Find My Edge panel: strongest edges on the left ranked by expectancy in R, biggest leaks on the right. Each row shows the trade count and total R behind the figure."
          width={3732}
          height={1536}
          sizes={SHOT_SIZES}
          caption={DEMO_CAPTION}
        />
      );
    case "import":
      return <ImportCard />;
    case "review":
      return <ReviewCard />;
  }
}

function Panel({ tab, active }: { tab: TourTab; active: boolean }) {
  return (
    <div
      role="tabpanel"
      id={`tour-panel-${tab.id}`}
      aria-labelledby={`tour-tab-${tab.id}`}
      // Focusable only while it is the one showing (the ARIA pattern's panel
      // stop); inert hides the others from keyboard and screen readers.
      tabIndex={active ? 0 : -1}
      inert={!active}
      // content-start: stacked (below lg), a shorter panel keeps its text and
      // picture together and leaves the spare height below them, rather than
      // the grid stretching the gap between the two.
      className={`grid content-start gap-8 rounded-2xl lg:content-center [grid-area:1/1] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-12 ${
        active ? "" : "invisible"
      }`}
    >
      <div className="flex flex-col items-start gap-4">
        <h3 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
          {tab.headline}
        </h3>
        <ul className="flex flex-col gap-3">
          {tab.bullets.map((bullet) => (
            <li key={bullet} className="flex items-start gap-2.5 text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
              <Check className="mt-1 h-4 w-4 shrink-0 text-zinc-500" strokeWidth={2} />
              {bullet}
            </li>
          ))}
        </ul>
        {/* "Paid" alone reads as buyable today, and it isn't yet. */}
        {tab.paid && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Part of the paid plan, coming soon.{" "}
            <a href="#waitlist" className="font-medium text-primary hover:underline">
              Join the waitlist
            </a>
          </p>
        )}
      </div>
      <div className="min-w-0">
        <Visual kind={tab.visual} />
      </div>
    </div>
  );
}

export function FeatureTour() {
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (index: number) => {
    setSelected(index);
    tabRefs.current[index]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = TOUR_TABS.length - 1;
    // From the tab that has focus, which is normally the selected one.
    const focused = tabRefs.current.findIndex((el) => el === document.activeElement);
    const from = focused === -1 ? selected : focused;
    const next =
      e.key === "ArrowRight" ? (from === last ? 0 : from + 1)
      : e.key === "ArrowLeft" ? (from === 0 ? last : from - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : null;
    if (next === null) return;
    e.preventDefault();
    select(next);
  };

  return (
    <section id="features" className="scroll-mt-20">
      <SectionHeadline>What it does after you log a trade</SectionHeadline>

      <div className="mx-auto w-full max-w-[77rem] px-6 sm:px-10">
        <div
          role="tablist"
          aria-label="Feature tour"
          onKeyDown={onKeyDown}
          className="mb-10 flex flex-wrap gap-2"
        >
          {TOUR_TABS.map((tab, i) => {
            const active = i === selected;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`tour-tab-${tab.id}`}
                aria-selected={active}
                aria-controls={`tour-panel-${tab.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => select(i)}
                className={`rounded-lg border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                  active
                    ? "border-zinc-900 bg-white text-zinc-900 dark:border-zinc-100 dark:bg-card dark:text-zinc-50"
                    : "border-zinc-200 text-zinc-600 hover:border-zinc-400 hover:text-zinc-900 dark:border-subtle dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-100"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="grid">
          {TOUR_TABS.map((tab, i) => (
            <Panel key={tab.id} tab={tab} active={i === selected} />
          ))}
        </div>
      </div>
    </section>
  );
}
