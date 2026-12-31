import { LedgerSection } from "@/components/ui/Ledger";
import type { Metadata } from "next";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import {
  FREE_TOOL_SECTION,
  FreeToolRow,
  FreeToolCta,
  FreeToolHero,
  freeToolMetadata,
  JsonLd,
  SignUpButton,
} from "@/components/landing/free-tools";
import { FREE_TOOLS, FREE_TOOLS_HUB } from "@/lib/free-tools";
import { SITE_URL } from "@/lib/site";

// Every free tool on one page (src/lib/free-tools.ts). The footer links here
// for the ones it doesn't name, and every tool's "More free tools" row ends
// with a link back.

const TITLE = "Free Trading Tools for Swing Traders | Trading Lenz";
const DESCRIPTION =
  "Free trading tools: position size and risk/reward calculators, a pre-trade checklist, a trading plan template and practical guides. No sign-up.";

export const metadata: Metadata = freeToolMetadata({ path: FREE_TOOLS_HUB, title: TITLE, description: DESCRIPTION });

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "ItemList",
  name: "Free trading tools",
  itemListElement: FREE_TOOLS.map((tool, i) => ({
    "@type": "ListItem",
    position: i + 1,
    name: tool.name,
    url: `${SITE_URL}${tool.path}`,
  })),
};

const KINDS = ["Calculator", "Template", "Guide"] as const;
const HEADINGS: Record<(typeof KINDS)[number], string> = {
  Calculator: "Calculators",
  Template: "Templates and checklists",
  Guide: "Guides",
};

export default function FreeToolsPage() {
  return (
    <div data-v2-page="landing" className="flex flex-1 flex-col">
      <JsonLd data={JSON_LD} />
      <LandingHeader />

      <FreeToolHero title="Free trading tools">
        Know your risk before you buy, and learn something from every trade. All free, no sign-up, and nothing you
        type is saved or sent.
      </FreeToolHero>

      {KINDS.map((kind) => (
        <section key={kind} className={`${FREE_TOOL_SECTION} pb-10`}>
          <LedgerSection title={HEADINGS[kind]}>
            <div className="grid gap-x-8 sm:grid-cols-2 [&>*:first-child]:border-t-0 [&>*:first-child]:pt-0 sm:[&>*:nth-child(2)]:border-t-0 sm:[&>*:nth-child(2)]:pt-0">
              {FREE_TOOLS.filter((t) => t.kind === kind).map((tool) => (
                <FreeToolRow key={tool.path} {...tool} />
              ))}
            </div>
          </LedgerSection>
        </section>
      ))}

      <div className="pt-4">
        <FreeToolCta heading="Now find out what works for you" actions={<SignUpButton />}>
          <p>
            Trading Lenz finds your winning patterns in under 20 trades, no math: the setup that works
            best for you and the mistake that costs you most. Free, no card.
          </p>
        </FreeToolCta>
      </div>

      <LandingFooter />
    </div>
  );
}
