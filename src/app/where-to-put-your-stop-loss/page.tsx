import type { Metadata } from "next";
import Link from "next/link";
import { ChecklistPopup } from "@/components/landing/checklist-popup";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import {
  articleJsonLd,
  type FaqItem,
  faqJsonLd,
  FREE_TOOL_SECTION,
  FreeToolCta,
  FreeToolHero,
  freeToolMetadata,
  JsonLd,
  MoreFreeTools,
  PROSE,
  SignUpButton,
} from "@/components/landing/free-tools";

// A public guide for the search "where to put a stop loss", written for
// beginner swing traders. Fully server-rendered: no client component.
//
// The worked scenario's numbers are tied together and must move as one:
// $10,000 account, 1% risk = $100, entry $50.00, swing low $47.40, ATR $1.50
// (2 x ATR = $3.00), stop $47.00, risk $3.00/share, 33 shares ($100 / $3 =
// 33.3, rounded down), 1R = $99. Outcomes: stopped at $47 = -$99 = -1R; sold
// at $56 = +$198 = +2R; gapped open at $45 = -$165 = -1.67R.
//
// What it says about Trading Lenz must stay true: the stop history is the
// free trade Timeline (src/components/trade-card/trade-timeline.tsx), moved
// stops are a detected mistake on the free Insights page
// (src/lib/mistakes/analyze.ts), and MAE is PAID (src/lib/plans/
// paid-features.ts, "excursions") -- never describe it as free.

const PATH = "/where-to-put-your-stop-loss";
const PUBLISHED = "2026-12-19";
const TITLE = "Where to Put Your Stop Loss on a Swing Trade | Trading Lenz";
const HEADLINE = "Where to put your stop loss";
const DESCRIPTION =
  "Learn 4 simple ways to place a stop loss on a swing trade, the mistakes beginners make, and how to track if your stops work.";

export const metadata: Metadata = freeToolMetadata({
  path: PATH,
  title: TITLE,
  description: DESCRIPTION,
  article: { published: PUBLISHED },
});

/** Shown on the page and sent as FAQPage structured data, from this one list. */
const FAQ: FaqItem[] = [
  {
    question: "Should I use a stop loss on every trade?",
    answer:
      "For most beginners, yes. A stop decides your biggest loss before you enter, while you are still calm. Without one, a normal loss can turn into a large one while you wait for the price to come back. Even if you prefer to exit by hand, write down the price where you will get out, and stick to it.",
  },
  {
    question: "How far away should my stop loss be?",
    answer:
      "Far enough that normal day-to-day movement doesn't hit it, and close enough that being wrong stays a small loss. Place it where your reason for the trade is proven wrong, such as just under the last swing low, then pick a position size so that distance costs you only a small part of your account, often 1% or less.",
  },
  {
    question: "Is it bad to move my stop loss?",
    answer:
      "Moving it further away to avoid a loss is one of the most common beginner mistakes, because it makes the loss bigger than you planned. Moving it up behind a rising price to protect a gain is a different thing and can be part of a plan. Decide your rule for moving stops before the trade, not while it is going against you.",
  },
  {
    question: "Why do I keep getting stopped out right before the price goes up?",
    answer:
      "Usually because the stop is too tight or sits where many other traders put theirs, such as exactly on a round number or right at the swing low. Normal movement reaches it, then the price carries on. Try placing it a little below the obvious level, or use a multiple of ATR, and buy fewer shares so the dollar risk stays the same.",
  },
];

const JSON_LD = articleJsonLd({ path: PATH, headline: HEADLINE, description: DESCRIPTION, published: PUBLISHED });
const FAQ_JSON_LD = faqJsonLd(FAQ);

const { h2: H2, h3: H3, p: P, ul: UL, b: B, a: A } = PROSE;

/** The same 33 shares and $99 risk, ending three ways. Each R is exact. */
const OUTCOMES: [string, string, string][] = [
  ["Price falls to $47 and the stop sells", "−$99", "−1R"],
  ["Price climbs and you sell at $56", "+$198", "+2R"],
  ["Bad news overnight, it opens at $45", "−$165", "−1.67R"],
];

export default function WhereToPutYourStopLossPage() {
  return (
    <div data-v2-page="landing" className="flex flex-1 flex-col">
      <JsonLd data={JSON_LD} />
      <JsonLd data={FAQ_JSON_LD} />
      <LandingHeader />

      <FreeToolHero title="Where to put your stop loss">
        A stop loss decides how much a trade can cost you before you ever click buy. This guide
        shows four simple ways to place one on a swing trade, the mistakes almost every beginner
        makes, and how to check whether your stops are actually working.
      </FreeToolHero>

      <article className={`${FREE_TOOL_SECTION} pb-14`}>
        <div className="max-w-2xl">
          <p className={P.replace("mt-4 ", "")}>
            You don&rsquo;t need any math beyond simple subtraction, and every term is explained as
            it comes up. If you want somewhere to record your stops as you go,{" "}
            <Link href="/sign-up" className={A}>
              Trading Lenz, a free trading journal
            </Link>
            , keeps the whole history of each one.
          </p>

          <h2 className={H2}>What a stop loss is</h2>
          <p className={P}>
            A <span className={B}>stop loss</span> (or just &ldquo;stop&rdquo;) is a price you pick in
            advance where you will sell if the trade goes against you. You can leave it with your
            broker as an order, so it sells for you, or keep it written down and sell by hand when
            the price gets there.
          </p>
          <p className={P}>
            Its job is not to predict anything. It answers one question before the trade starts:
            &ldquo;At what price am I wrong about this idea?&rdquo; Once you know that, you know
            your worst normal loss, and you can choose a position size that keeps that loss small.
          </p>

          <h2 className={H2}>Four ways to place your stop</h2>
          <p className={P}>
            None of these is &ldquo;the right one&rdquo;. They are four common starting points.
            Many traders use one to find the price and the last one to decide how many shares to
            buy.
          </p>

          <h3 className={H3}>1. Under the recent swing low</h3>
          <p className={P}>
            A <span className={B}>swing low</span> is the bottom of the last dip on the chart: the
            price fell, made a low point, then turned back up. If you buy because the stock is
            rising, a fall back below that low is a sign the rise has stalled.
          </p>
          <p className={P}>
            So you place the stop a little under it, not exactly on it. If the last swing low is
            $47.40, a stop at $47.00 gives the price some room to wobble without breaking the
            pattern you bought.
          </p>

          <h3 className={H3}>2. Under a moving average</h3>
          <p className={P}>
            A <span className={B}>moving average</span> is the average closing price over a set
            number of days, drawn as a smooth line on the chart. The 20-day and 50-day are popular
            with swing traders. In a steady uptrend, the price often dips to one of these lines and
            bounces off it.
          </p>
          <p className={P}>
            If your stock keeps bouncing off the 20-day line, you might put your stop a little
            under that line. A close well below it suggests the trend you were riding has changed.
            Remember the line moves every day, so check the price again before you set the order.
          </p>

          <h3 className={H3}>3. Using ATR (how much the stock usually moves)</h3>
          <p className={P}>
            <span className={B}>ATR</span> stands for average true range. Ignore the name: it is
            simply how much a stock typically moves in one day, in dollars, averaged over the last
            couple of weeks (14 days is the usual setting). Most charting sites will show it for
            you.
          </p>
          <p className={P}>
            A calm stock might have an ATR of $0.50; a jumpy one $4.00. A stop the same distance
            away would be far too wide for the first and far too tight for the second. So instead,
            many traders place the stop a set number of ATRs below the entry, often 1.5 or 2. If
            ATR is $1.50 and you buy at $50, a 2 × ATR stop is $3.00 lower, at $47.00.
          </p>

          <h3 className={H3}>4. A fixed percentage of your account</h3>
          <p className={P}>
            This one doesn&rsquo;t pick the stop price. It decides how much you are allowed to lose
            if the stop is hit, called your <span className={B}>risk per trade</span>. A common
            beginner rule is 1% of the account: with $10,000, the most any one trade may cost is
            $100.
          </p>
          <p className={P}>
            You then pick the stop with one of the methods above and buy only as many shares as
            fit inside that $100. A wide stop means fewer shares; a tight stop allows more. The
            free{" "}
            <Link href="/position-size-calculator" className={A}>
              position size calculator
            </Link>{" "}
            does the division for you.
          </p>

          <h2 className={H2}>A worked scenario</h2>
          <p className="mt-4 border-l-2 border-zinc-300 pl-4 text-sm leading-relaxed text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
            This is a made-up story to show the math. It is not a real trade, anyone&rsquo;s
            result, or a recommendation.
          </p>
          <p className={P}>
            Say you have a $10,000 account and you risk 1% per trade, so $100 at most. You like a
            stock at $50. Its last swing low was $47.40 and its ATR is $1.50, so a stop at $47.00
            sits just under the low and about 2 ATRs away. Both methods point to the same spot.
          </p>
          <p className={P}>
            From $50 down to $47 is $3.00 of risk on each share. $100 divided by $3.00 is 33.3, so
            you buy <span className={B}>33 shares</span>. If the stop is hit, you lose 33 × $3.00 ={" "}
            <span className={B}>$99</span>.
          </p>
          <p className={P}>
            That $99 is your <span className={B}>R</span>: one unit of risk on this trade. Measuring
            results in R lets you compare trades of any size, and the guide{" "}
            <Link href="/what-is-an-r-multiple" className={A}>
              what is an R multiple?
            </Link>{" "}
            explains it in full. Here are three ways the same trade could end:
          </p>
          <div className="mt-5 border-y border-zinc-200 dark:border-subtle">
            <table className="w-full text-left text-sm tabular-nums">
              <thead className="text-xs text-zinc-500">
                <tr>
                  <th scope="col" className="px-4 py-2.5 first:pl-0 last:pr-0 font-medium">What happens</th>
                  <th scope="col" className="px-4 py-2.5 first:pl-0 last:pr-0 text-right font-medium">P/L</th>
                  <th scope="col" className="px-4 py-2.5 first:pl-0 last:pr-0 text-right font-medium">R</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-subtle">
                {OUTCOMES.map(([outcome, pl, r]) => (
                  <tr key={outcome}>
                    <th scope="row" className="px-4 py-2.5 first:pl-0 last:pr-0 font-medium text-zinc-700 dark:text-zinc-300">
                      {outcome}
                    </th>
                    <td className="px-4 py-2.5 first:pl-0 last:pr-0 text-right text-zinc-900 dark:text-zinc-100">{pl}</td>
                    <td
                      className={`px-4 py-2.5 first:pl-0 last:pr-0 text-right font-semibold ${r.startsWith("−") ? "text-loss" : "text-profit"}`}
                    >
                      {r}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={P}>
            The first row is the stop doing its job: a planned, small loss. The last row is the
            warning. A stop order sells at the next available price, and if the stock opens below
            your stop, that price can be worse than your stop. That is why a 1% plan can still
            lose a bit more than 1% now and then. To see what a gap would cost on your own trade, try
            the{" "}
            <Link href="/gap-risk-calculator" className={A}>
              gap risk calculator
            </Link>
            .
          </p>

          <h2 className={H2}>5 common beginner mistakes</h2>
          <ul className={UL}>
            <li>
              <span className={B}>Moving the stop further away.</span> The price gets close, you
              don&rsquo;t want the loss, so you lower the stop. Now the loss you planned is bigger,
              and the habit tends to repeat on exactly the trades that keep falling.
            </li>
            <li>
              <span className={B}>Putting the stop too tight.</span> A stop a few cents under your
              entry gets hit by ordinary daily movement, even when your idea was right. Check it
              against the ATR: a stop closer than about one day&rsquo;s normal move is usually too
              close.
            </li>
            <li>
              <span className={B}>Using round numbers.</span> Lots of traders put stops at $45.00 or
              $50.00, so prices often dip to those levels and sell all those stops at once. Placing
              yours a little below, say $44.80, avoids the crowd.
            </li>
            <li>
              <span className={B}>Trading with no stop at all.</span> Without one there is no
              limit, and no defined risk to size the trade from. A small loss you &ldquo;hope will
              come back&rdquo; can quietly become the biggest loss in your account.
            </li>
            <li>
              <span className={B}>Ignoring gaps.</span> Prices can jump overnight on earnings or
              news, skipping right past your stop. Know when a company reports earnings, and keep
              your size small enough that a gap hurts but doesn&rsquo;t wreck the account.
            </li>
          </ul>

          <h2 className={H2}>How to know if your stops work</h2>
          <p className={P}>
            One stopped-out trade tells you nothing. Twenty or thirty start to show a pattern, but
            only if you wrote them down. So log every trade: the entry, the stop you planned, the
            stop you ended with, and the exit. The guide on{" "}
            <Link href="/how-to-journal-a-swing-trade" className={A}>
              how to journal a swing trade
            </Link>{" "}
            shows what to write.
          </p>
          <p className={P}>
            Then, every week or two, look back at the trades that hit their stop and ask where the
            price went next:
          </p>
          <ul className={UL}>
            <li>
              <span className={B}>It kept falling.</span> The stop saved you from a bigger loss.
              That is a stop working.
            </li>
            <li>
              <span className={B}>It turned around and went up soon after.</span> If this happens
              again and again, your stops are probably too tight or sitting on obvious levels.
            </li>
            <li>
              <span className={B}>You moved the stop first.</span> Compare those trades with the
              ones where you left it alone. The difference is usually clear.
            </li>
          </ul>
          <p className={P}>
            Trading Lenz does the record-keeping part for you. Every change you make to a
            trade&rsquo;s stop shows up on that trade&rsquo;s timeline, so you can see the stop you
            planned and every move after it. Moved stops are also flagged on their own as a mistake,
            without you tagging anything. On the paid plan, it also measures how far each trade went
            against you before it closed, called <span className={B}>MAE</span> (maximum adverse
            excursion), which shows whether your stops sit further away than they need to.{" "}
            <Link href="/sign-up" className={A}>
              Sign up for Trading Lenz free
            </Link>{" "}
            to start tracking your stops.
          </p>

          <h2 className={H2}>Frequently asked questions</h2>
          {FAQ.map(({ question, answer }) => (
            <section key={question}>
              <h3 className={H3}>{question}</h3>
              <p className={P}>{answer}</p>
            </section>
          ))}

          <p className="mt-12 border-t border-zinc-200 pt-6 text-sm text-zinc-500 dark:border-subtle">
            This guide is for education only and is not financial advice. Trading involves risk,
            and you can lose money, including more than you planned if a price gaps past your stop.
          </p>
        </div>
      </article>

      <FreeToolCta heading="Find out if your stops are helping you" actions={<SignUpButton />}>
        <p>Trading Lenz finds your winning patterns in under 20 trades, no math. Free, no card.</p>
      </FreeToolCta>

      <MoreFreeTools current={PATH} />
      <LandingFooter />
      <ChecklistPopup path={PATH} />
    </div>
  );
}
