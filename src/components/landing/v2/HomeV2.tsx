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
import { createClient } from "@/lib/supabase/server";
import { listFeaturedReviews } from "@/lib/reviews/queries";

// The homepage.
//
// It is static on purpose: every section is complete in the server HTML and
// nothing fades, slides, rotates or loops, except the turning cards in How it
// works (Alon's request, 25 Dec 2026). Colour is one gray scale plus blue
// for the primary button and links; green and red appear only on P/L figures.
// (The unslop redesign, 2026-12. See docs/design-audit.md for what it
// replaced.)

export async function HomeV2() {
  const userId = await getUserIdFromHeader();

  if (userId) {
    redirect("/dashboard");
  }

  // Reviews Alon picked (0064). Signed out, so the anonymous client: the
  // function returns only what a homepage card shows. Never throws.
  const reviews = await listFeaturedReviews(await createClient());

  return (
    <div data-v2-home className="relative flex flex-1 flex-col overflow-x-clip">
      {/* Anonymous view count only -- see the component. Renders nothing. */}
      <PublicViewBeacon path="/" />
      <LandingHeader />
      <Hero />
      <ImportStrip />
      <Band>
        <HowItWorks />
      </Band>
      <Band>
        <FeatureTour />
      </Band>
      <Band>
        <NoMadeUpNumbers />
      </Band>
      <Band>
        <FeatureRows />
      </Band>
      <Band>
        <TrustTrio />
        <Reviews reviews={reviews} />
      </Band>
      <Band>
        <PricingTeaser />
      </Band>
      <Band>
        <Faq />
      </Band>
      <Band>
        <ClosingCTA />
      </Band>
      <LandingFooter />
    </div>
  );
}
