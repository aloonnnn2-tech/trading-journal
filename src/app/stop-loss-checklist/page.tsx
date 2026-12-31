import type { Metadata } from "next";
import Link from "next/link";
import { TradingChecklist } from "@/app/trading-checklist/checklist";
import { FREE_TOOL_SECTION, FreeToolCta, FreeToolHero, PROSE, SignUpButton } from "@/components/landing/free-tools";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { CHECKLIST_PATH } from "@/lib/checklist-popup/constants";
import { STOP_LOSS_CHECKLIST } from "@/lib/free-tools/stop-loss-checklist";

// What the popup and its email link to. Anyone with the link can open it, but
// it is kept out of search and the free-tools list: it is what people leave
// an address for.
export const metadata: Metadata = {
  title: { absolute: "Stop-Loss Checklist for Swing Traders | Trading Lenz" },
  robots: { index: false },
};

export default function StopLossChecklistPage() {
  return (
    <div data-v2-page="landing" className="flex flex-1 flex-col print:bg-white">
      <LandingHeader />

      <FreeToolHero title="Stop-loss checklist">
        Keep a small loss from turning into a big one. Go through this before you enter, while you&rsquo;re in, and after you&rsquo;re out. Use it
        here, print it, or choose &ldquo;Save as PDF&rdquo; when you print. Nothing you tick is saved or sent.
      </FreeToolHero>

      <section className={`${FREE_TOOL_SECTION} pb-14`} aria-label="Checklist">
        <div className="max-w-2xl">
          <TradingChecklist
            groups={STOP_LOSS_CHECKLIST}
            title="Stop-loss checklist"
            printNote="Before, during and after every swing trade."
            readyText="All done."
            path={CHECKLIST_PATH}
          />
          <p className={`${PROSE.p} print:hidden`}>
            Not sure where the stop should go? Read{" "}
            <Link href="/where-to-put-your-stop-loss" className={PROSE.a}>
              where to put your stop loss
            </Link>
            , or work out your size with the{" "}
            <Link href="/position-size-calculator" className={PROSE.a}>
              position size calculator
            </Link>
            .
          </p>
          <p className="mt-6 text-sm text-zinc-500 print:hidden">
            This checklist is for education only and is not financial advice. Trading involves risk, and you can lose
            money, including more than you planned if a price gaps past your stop.
          </p>
        </div>
      </section>

      <FreeToolCta heading="Find out what moving your stop costs you" actions={<SignUpButton />}>
        <p>
          Trading Lenz keeps the history of every stop you set and move, and flags the trades where you moved it, so
          you can see what it does to your results.
        </p>
      </FreeToolCta>
      <LandingFooter />
    </div>
  );
}
