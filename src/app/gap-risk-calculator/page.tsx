import type { Metadata } from "next";
import Link from "next/link";
import { CountClick } from "@/components/landing/count-click";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import {
  breadcrumbJsonLd,
  type FaqItem,
  faqJsonLd,
  FREE_TOOL_SECTION,
  FREE_TOOL_SECTION_WIDE,
  FreeToolCta,
  FreeToolHero,
  freeToolMetadata,
  JsonLd,
  MoreFreeTools,
  PROSE,
  SignUpButton,
  webAppJsonLd,
} from "@/components/landing/free-tools";
import { PublicViewBeacon } from "@/components/public-view-beacon";
import { GAP_RISK_COUNTS } from "@/lib/tracking/public-counts";
import { GapRiskCalculator } from "./calculator";

// A free public tool for the question "what do I lose if the stock opens past
// my stop?". Server-rendered text around one client component; the math is in
// src/lib/gap-risk/calculate.ts under tests.
//
// The text uses the calculator's own example, and the numbers move together:
// long 125 shares at $50, stop $48, now $49, $25,000 account, 10% gap. Opens
// $44.10, loses $737.50 (2.95R) instead of $250; 750 / 5.90 = 127 shares.
//
// What it says about Trading Lenz must stay true: the mistake tag is typed by
// the user, and the comparison is the free Mistakes panel on Insights. No
// paid features on this page (spec).

const PATH = "/gap-risk-calculator";
const NAME = "Gap risk calculator";
const TITLE = "Gap Risk Calculator: What If a Stock Gaps Past Your Stop? | Trading Lenz";
const DESCRIPTION =
  "Free gap risk calculator for swing traders. See what you really lose if a stock opens past your stop after earnings, and how many shares are safe to hold.";

export const metadata: Metadata = freeToolMetadata({ path: PATH, title: TITLE, description: DESCRIPTION });

/** Shown on the page and sent as FAQPage structured data, from this one list. */
const FAQ: FaqItem[] = [
  {
    question: "Can a stock gap past my stop without earnings?",
    answer:
      "Yes. Any news that comes out while the market is closed can do it: a takeover offer, a drug trial result, an analyst downgrade, or a bad day in the wider market. Earnings are just the gap risk you can see coming, because the date is announced in advance.",
  },
  {
    question: "Does a stop loss work overnight?",
    answer:
      "Usually not. At most brokers a normal stop order on a stock only triggers during regular market hours, so it waits for the next open. Some brokers offer orders that also work in extended hours, but few shares trade then and the price can still jump past your stop. Check your broker's rules.",
  },
  {
    question: "How many shares can I hold so a gap doesn't hurt too much?",
    answer:
      "Divide the most you'd accept losing by what each share would lose in the gap, then round down. With a $25,000 account and a 3% limit you accept losing $750. If the gap would cost $5.90 a share, that is 127 shares. If your normal risk rule allows fewer, use the smaller number.",
  },
  {
    question: "Is the gap size I enter the most I can lose?",
    answer:
      "No. It is only a what-if. The real gap can be bigger than the usual move or the expected move, so check the larger rows in the table too. On a short trade there is no upper limit to how far a price can rise.",
  },
];

const JSON_LD = webAppJsonLd({ path: PATH, name: NAME, description: DESCRIPTION });
const BREADCRUMB_JSON_LD = breadcrumbJsonLd({ path: PATH, name: NAME });
const FAQ_JSON_LD = faqJsonLd(FAQ);

const { h2: H2, h3: H3, p: P, ul: UL, b: B, a: A } = PROSE;

const CTA_TEXT =
  "Log your trades free. Trading Lenz finds your winning patterns once you have 10 closed trades, with no math.";

export default function GapRiskCalculatorPage() {
  return (
    // The text runs the width of the screen (`wide`); only the calculator and
    // the note under it keep the centred column (Alon, 2026-12-31).
    <div data-v2-page="landing" className="flex flex-1 flex-col">
      <PublicViewBeacon path={GAP_RISK_COUNTS.view} />
      <JsonLd data={JSON_LD} />
      <JsonLd data={BREADCRUMB_JSON_LD} />
      <JsonLd data={FAQ_JSON_LD} />
      <LandingHeader />

      <FreeToolHero wide title="What if the stock gaps past your stop?">
        A gap is when a stock opens at a very different price from its last close, often after
        earnings (the company&rsquo;s results). Your stop can&rsquo;t sell at a price that never
        traded, so you get out near the open instead, and lose more than you planned. Enter your
        trade to see how much, and how many shares keep that loss small enough to live with.
      </FreeToolHero>

      <section className={`${FREE_TOOL_SECTION} pb-14`} aria-label="Calculator">
        <GapRiskCalculator />
        <p className="mt-6 text-sm leading-relaxed text-zinc-500">
          <span className="font-semibold">R</span> is the loss you planned: what you lose if the stop
          works as expected. 2R means twice that. Nothing you type leaves your browser. The
          calculator assumes you get out at the opening price; the real price can be a little better
          or worse.
        </p>
      </section>

      <FreeToolCta
        wide
        heading="See what your own trades say"
        actions={
          <CountClick countKey={GAP_RISK_COUNTS.signUpResults}>
            <SignUpButton />
          </CountClick>
        }
      >
        <p>{CTA_TEXT}</p>
      </FreeToolCta>

      <article className={`${FREE_TOOL_SECTION_WIDE} pb-14`}>
        <div>
          <h2 className={H2.replace("mt-12 ", "")}>Why didn&rsquo;t my stop loss protect me from the gap?</h2>
          <p className={P}>
            Because a stop loss is an instruction to sell once the price reaches your stop, not a
            promise to sell at that price. If the stock closes at $49 and opens at $44.10, it never
            trades at your $48 stop. The order triggers at the open and sells for about $44.10.
          </p>
          <p className={P}>
            On 125 shares bought at $50, that is a loss of $737.50 instead of the $250 you planned,
            or <span className={B}>2.95R</span>. The guide{" "}
            <Link href="/what-is-an-r-multiple" className={A}>
              what is an R multiple?
            </Link>{" "}
            explains that unit in full, and{" "}
            <Link href="/where-to-put-your-stop-loss" className={A}>
              where to put your stop loss
            </Link>{" "}
            covers choosing the stop itself. A stop still does its job on normal days. It just
            can&rsquo;t limit an overnight jump. How many shares you hold can.
          </p>

          <h2 className={H2}>Should I hold a swing trade through earnings?</h2>
          <p className={P}>
            There is no answer that is right for everyone: holding means you could gain or lose
            several times your planned risk overnight, and nobody can know which beforehand. Good
            results don&rsquo;t settle it either, because stocks sometimes fall on good news.
          </p>
          <p className={P}>If you don&rsquo;t want the full risk, there are two common ways to handle it:</p>
          <ul className={UL}>
            <li>
              <span className={B}>Make the position smaller before earnings.</span> You stay in the
              trade, but a gap costs you less. The price of that is a smaller gain if it goes your
              way.
            </li>
            <li>
              <span className={B}>Sell before earnings.</span> You take the gap risk off completely.
              The price of that is missing the move if it&rsquo;s a good one, though you can always
              buy again afterwards.
            </li>
          </ul>
          <p className={P}>
            Whichever you choose, decide it when you enter the trade, not the evening before the
            report. If you{" "}
            <Link href="/sign-up" className={A}>
              keep a free journal in Trading Lenz
            </Link>{" "}
            and add your own tag, such as &ldquo;held through earnings&rdquo;, to the mistakes field
            of each trade you held, it can compare those trades with all your others and show whether
            the habit helps or hurts you.
          </p>

          <h2 className={H2}>Stop-market vs stop-limit after a gap</h2>
          <p className={P}>
            After a gap, a stop-market order gets you out at a bad price, while a stop-limit order may
            not get you out at all.
          </p>
          <ul className={UL}>
            <li>
              <span className={B}>Stop-market:</span> once the price reaches your stop, it sells at
              the next available price. After a gap, that is close to the open.
            </li>
            <li>
              <span className={B}>Stop-limit:</span> once the price reaches your stop, it sells only
              at your limit price or better. Say your stop is $48 and your limit is $47.50. If the
              stock opens at $44.10, nobody is paying $47.50, so you still own the shares, and the
              loss grows if it keeps falling.
            </li>
          </ul>
          <p className={P}>
            So the choice is between a known exit at an unknown price, and a known price with no
            certain exit. Many brokers just call the first one a &ldquo;stop order&rdquo;, so check
            which kind yours places.
          </p>

          <h2 className={H2}>How to find a stock&rsquo;s usual earnings move</h2>
          <p className={P}>
            Look at the expected move on your broker&rsquo;s options chain, or at how far the stock
            moved after its last few earnings reports.
          </p>
          <ul className={UL}>
            <li>
              <span className={B}>Expected move:</span> how far options prices suggest the stock could
              go, up or down, by a certain date. The options chain is the list of a stock&rsquo;s
              options in your broker&rsquo;s app. Pick the first expiry date after the report. You
              don&rsquo;t need to trade options to read it.
            </li>
            <li>
              <span className={B}>Past earnings days:</span> find the last four to eight reports on
              the chart. For each one, compare the close before the report with the next open, as a
              percentage. Note the average and the biggest one.
            </li>
          </ul>
          <p className={P}>
            Both are guides, not limits. Try the usual move in the calculator first, then the biggest
            one, and see whether you could live with both.
          </p>

          <h2 className={H2}>Frequently asked questions</h2>
          {FAQ.map(({ question, answer }) => (
            <section key={question}>
              <h3 className={H3}>{question}</h3>
              <p className={P}>{answer}</p>
            </section>
          ))}

          <p className="mt-12 border-t border-zinc-200 pt-6 text-sm text-zinc-500 dark:border-subtle">
            This calculator is for education only and is not financial advice. Trading involves risk,
            and you can lose money, including more than you planned if a price gaps past your stop.
          </p>
        </div>
      </article>

      <FreeToolCta
        wide
        heading="Track your trades for free"
        actions={
          <CountClick countKey={GAP_RISK_COUNTS.signUpFooter}>
            <SignUpButton />
          </CountClick>
        }
      >
        <p>{CTA_TEXT}</p>
      </FreeToolCta>

      <MoreFreeTools wide current={PATH} />
      <LandingFooter />
    </div>
  );
}
