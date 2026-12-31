import { MAIN_BUTTON } from "@/components/ui/choice";
import { LedgerSection } from "@/components/ui/Ledger";
import type { Metadata } from "next";
import Link from "next/link";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { PublicViewBeacon } from "@/components/public-view-beacon";
import { PAID_GROUPS } from "@/lib/plans/paid-features";

// The long version of the paid plan.
//
// The pricing section already has a two-minute walkthrough modal. This is the
// page for the reader who wants to know exactly what they would be paying for
// before they decide, and it answers three questions per feature rather than
// listing names: what it is, how it works, and how you would actually use it.
//
// The features themselves, and the rules for listing one, live in
// src/lib/plans/paid-features.ts (shared with the in-app Plans panel).

export const metadata: Metadata = {
  title: "What the paid plan tells you about your trading — Trading Lenz",
  description:
    "Know what to trade more, what to drop and what to fix. What each part of the paid plan tells you, and how it works. The free journal stays complete.",
};

export default function PaidPlanPage() {
  return (
    <div data-v2-page="landing" className="flex flex-1 flex-col">
      <PublicViewBeacon path="/paid-plan" />
      <LandingHeader />

      <section className="mx-auto w-full max-w-6xl px-6 pt-16 pb-10 sm:px-10">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-4xl">
          Know what to trade more, what to drop and what to fix
        </h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-zinc-600 dark:text-zinc-400">
          The free plan finds your winning patterns. The paid plan goes deeper.
          Here is what each part tells you, how it works and how you would use it. The free journal
          stays complete either way: nothing you rely on today moves behind this.
        </p>
        <p className="mt-3 max-w-2xl text-sm text-zinc-500">
          Billing is not live yet, so there is no price here to quote.
        </p>
      </section>

      {PAID_GROUPS.map((group) => (
        <section key={group.group} className="mx-auto w-full max-w-6xl px-6 pb-12 sm:px-10">
          <LedgerSection title={group.group} description={group.blurb}>
            <div className="flex flex-col gap-8">
              {group.features.map((f) => (
                <article
                  key={f.name}
                  className="border-t border-zinc-200 pt-6 first:border-0 first:pt-0 dark:border-subtle"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                      {f.result}
                    </h3>
                    <span className="text-sm text-zinc-500 dark:text-zinc-400">
                      {f.name}, under {f.where}
                    </span>
                  </div>

                  <p className="mt-3 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                    {f.what}
                  </p>

                  {/* A definition list rather than three more paragraphs: the
                      reader is scanning for one of these three answers, and
                      labelling them is what makes that possible. */}
                  <dl className="mt-4 grid gap-x-10 gap-y-4 sm:grid-cols-2">
                    <div>
                      <dt className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        How it works
                      </dt>
                      <dd className="mt-1.5 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {f.how}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        How to use it
                      </dt>
                      <dd className="mt-1.5 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {f.use}
                      </dd>
                    </div>
                  </dl>
                </article>
              ))}
            </div>
          </LedgerSection>
        </section>
      ))}

      <section className="mx-auto w-full max-w-6xl px-6 pb-24 sm:px-10">
        <div className="border-t-2 border-zinc-900 dark:border-zinc-100 pt-5">
          <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            What you find out for free
          </h2>
          <p className="mt-2 max-w-2xl text-zinc-600 dark:text-zinc-400">
            Your winning patterns once ten trades are closed, and the mistakes that cost you. You also
            keep unlimited trades, the equity curve and drawdown, win rate, profit factor and
            expectancy, trading rules with automatic mistake tracking, goals, imports and exports, and edit history on every trade. It is a complete journal rather than a trial, and nothing in
            it expires.
          </p>
          <Link
            href="/sign-up"
            className={`mt-6 inline-block rounded-lg px-6 py-3 transition-colors ${MAIN_BUTTON}`}
          >
            Find my winning patterns
          </Link>
        </div>
      </section>

      <LandingFooter />
    </div>
  );
}
