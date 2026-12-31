import { redirect } from "next/navigation";
import { getUserIdFromHeader } from "@/lib/supabase/auth";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { Hero } from "@/components/landing/v2/Hero";
import { ImportStrip } from "@/components/landing/v2/ImportStrip";
import { HowItWorks } from "@/components/landing/v2/HowItWorks";
import { FeatureTour } from "@/components/landing/v2/FeatureTour";
import { NoMadeUpNumbers } from "@/components/landing/v2/NoMadeUpNumbers";
import { FeatureRows } from "@/components/landing/v2/FeatureRows";
import { TrustTrio } from "@/components/landing/v2/TrustTrio";
import { Reviews } from "@/components/landing/v2/Reviews";
import { PricingTeaser } from "@/components/landing/v2/PricingTeaser";
import { Faq } from "@/components/landing/v2/Faq";
import { ClosingCTA } from "@/components/landing/v2/ClosingCTA";
import { Band } from "@/components/landing/v2/Band";
import { PublicViewBeacon } from "@/components/public-view-beacon";
import { sampleHighlights } from "@/lib/sample-report/highlights";
import { listFeaturedReviews } from "@/lib/reviews/featured";

// The homepage.
//
// It is static on purpose: every section is complete in the server HTML and
// nothing fades, slides, rotates or loops, except the turning cards in How it
// works (Alon's request, 25 Dec 2026). Colour comes from the palette
// (src/styles/palettes.css); green and red appear only on P/L figures.
// (The unslop redesign, 2026-12. See docs/design-audit.md for what it
// replaced.)

export async function HomeV2() {
  const userId = await getUserIdFromHeader();

  if (userId) {
    redirect("/dashboard");
  }

  // Reviews Alon picked (0064), cached. Never throws.
  const reviews = await listFeaturedReviews();

  return (
    <div data-v2-home className="relative flex flex-1 flex-col overflow-x-clip">
      {/* Anonymous view count only -- see the component. Renders nothing. */}
      <PublicViewBeacon path="/" />
      <LandingHeader />
      <Hero />
      <ImportStrip />
      {/* What you find out, then how, then what comes with it. */}
      <Band tint>
        <FeatureTour />
      </Band>
      <Band>
        <HowItWorks findings={sampleHighlights().findings} />
      </Band>
      <Band tint>
        <FeatureRows />
      </Band>
      <Band>
        <NoMadeUpNumbers />
      </Band>
      <Band tint>
        <TrustTrio />
        <Reviews reviews={reviews} />
      </Band>
      <Band>
        <PricingTeaser />
      </Band>
      <Band tint>
        <Faq />
      </Band>
      <ClosingCTA />
      <LandingFooter />
    </div>
  );
}
