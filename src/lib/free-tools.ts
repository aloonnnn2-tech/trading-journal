// The free public tools: pages found through search that work without an
// account and lead to sign-up. One list, read by PUBLIC_PATHS, the sitemap,
// the footer, the /free-tools hub and each page's "More free tools" row, so a
// new tool is one entry here plus its page.

export interface FreeTool {
  path: string;
  /** Card and link text. */
  name: string;
  /** One sentence for the hub and "More free tools" cards. */
  blurb: string;
  kind: "Calculator" | "Guide" | "Template";
  /** Listed in the landing page footer. The rest are reached via the hub. */
  inFooter: boolean;
}

export const FREE_TOOLS: FreeTool[] = [
  {
    path: "/position-size-calculator",
    name: "Position size calculator",
    blurb: "How many shares to buy so a stopped-out trade loses exactly what you planned.",
    kind: "Calculator",
    inFooter: true,
  },
  {
    path: "/risk-reward-calculator",
    name: "Risk/reward calculator",
    blurb: "Find out if a trade is worth taking, and how often you need to win to break even.",
    kind: "Calculator",
    inFooter: true,
  },
  {
    path: "/gap-risk-calculator",
    name: "Gap risk calculator",
    blurb: "What you really lose if a stock opens past your stop, and how many shares are safe.",
    kind: "Calculator",
    inFooter: false,
  },
  {
    path: "/trading-checklist",
    name: "Pre-trade checklist",
    blurb: "Catch a bad trade before you take it: twelve questions to answer before every entry.",
    kind: "Template",
    inFooter: true,
  },
  {
    path: "/trading-rules-examples",
    name: "Trading rules examples",
    blurb: "Stop deciding in the moment: example rules for risk, entries, exits and mindset, ready to copy.",
    kind: "Guide",
    inFooter: true,
  },
  {
    path: "/trading-plan-template",
    name: "Trading plan template",
    blurb: "Know what you’ll do before the market opens: a one-page plan to print or copy.",
    kind: "Template",
    inFooter: false,
  },
  {
    path: "/what-is-an-r-multiple",
    name: "What is an R multiple?",
    blurb: "Tell a good trade from a big one, with worked examples.",
    kind: "Guide",
    inFooter: false,
  },
  {
    path: "/how-to-journal-a-swing-trade",
    name: "How to journal a swing trade",
    blurb: "Learn something from every trade: what to write before, during and after, with a free template.",
    kind: "Guide",
    inFooter: false,
  },
  {
    path: "/where-to-put-your-stop-loss",
    name: "Where to put your stop loss",
    blurb: "Know how much a trade can cost you before you buy: four simple ways to place a stop.",
    kind: "Guide",
    inFooter: true,
  },
];

export const FREE_TOOLS_HUB = "/free-tools";

export const FREE_TOOL_PATHS = [FREE_TOOLS_HUB, ...FREE_TOOLS.map((t) => t.path)];
