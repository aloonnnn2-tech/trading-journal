import { MAIN_BUTTON } from "@/components/ui/choice";
import Link from "next/link";
import { Check } from "lucide-react";
import { WaitlistForm } from "@/components/landing/WaitlistForm";
import { SectionHeadline } from "@/components/landing/v2/SectionHeadline";
import { FREE_FEATURES } from "@/lib/plans/paid-features";

// Free is the plan people can use today, so it is the main card. The paid plan
// isn't on sale: it gets a small block with the waitlist and a link to the
// page that explains it, and nothing that looks buyable.

export function PricingTeaser() {
  return (
    <section id="pricing" className="scroll-mt-20">
      <SectionHeadline>Free means free. No broker account required.</SectionHeadline>
      <div className="mx-auto grid w-full max-w-[77rem] items-start gap-10 px-6 sm:px-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)] lg:gap-14">
        <div>
          <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">Free</h3>
          <p className="mt-2 text-5xl font-semibold text-zinc-900 dark:text-zinc-50">
            <span className="tnum font-mono">$0</span>
          </p>
          <p className="mt-3 text-zinc-600 dark:text-zinc-400">
            A complete journal. Not a trial, and nothing expires.
          </p>
          <ul className="mt-7 grid gap-x-8 gap-y-3 text-[15px] text-zinc-700 dark:text-zinc-300 sm:grid-cols-2">
            {FREE_FEATURES.map((f) => (
              <li key={f} className="flex items-start gap-2.5">
                <Check aria-hidden className="mt-1 h-4 w-4 shrink-0 text-primary" strokeWidth={2} />
                {f}
              </li>
            ))}
          </ul>
          <Link
            href="/sign-up"
            className={`mt-9 block rounded-lg px-6 py-3 text-center sm:inline-block ${MAIN_BUTTON}`}
          >
            Start journaling free
          </Link>
        </div>

        <div className="border-t border-zinc-200 pt-6 dark:border-subtle lg:border-t-0 lg:pt-0">
          <h3 className="font-semibold text-zinc-900 dark:text-zinc-50">Paid plan, coming soon</h3>
          <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            The free plan keeps the record. The paid plan reviews it: each trade scored on
            execution, every way of cutting your trades ranked, and the month written up as a report.
          </p>
          <Link href="/paid-plan" className="mt-2 inline-block text-sm font-medium text-primary hover:underline">
            Read how every feature works
          </Link>
          <p className="mt-6 mb-3 text-sm text-zinc-600 dark:text-zinc-400">Get one email when it launches.</p>
          <WaitlistForm source="home-paid-card" secondary />
        </div>
      </div>
    </section>
  );
}
