import type { Metadata } from "next";
import { ChecklistPopup } from "@/components/landing/checklist-popup";
import { HomeV2 } from "@/components/landing/v2/HomeV2";
import { BASE_OPEN_GRAPH, HOME_DESCRIPTION, HOME_TITLE, siteJsonLd } from "@/lib/site";

// Issue 10 of docs/design-audit.md: the homepage was titled "Trading Lenz"
// and described in words that could belong to any journal. The strings are
// in src/lib/site.ts, under a test, because they are claims.
//
// `absolute` so no parent template can ever append to it, and og/twitter set
// explicitly: Next does not derive og:title or og:description from the page's
// own title and description, and a share card without them falls back to
// whatever the crawler guesses from the page body.
export const metadata: Metadata = {
  title: { absolute: HOME_TITLE },
  description: HOME_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    ...BASE_OPEN_GRAPH,
    url: "/",
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
  },
};

// The landing page. This is the v2 composition -- promoted here from
// /home-v2 once the side-by-side comparison was settled.
//
// The previous landing page's section list (Hero, ThreePillars, the step
// timeline and the non-v2 feature stories) is not deleted: those components
// still sit in src/components/landing/ and are simply no longer imported, so
// going back is an import list away. The old composition is also recoverable
// verbatim with `git show main:src/app/page.tsx`.
//
// Signed-in visitors are redirected to /dashboard inside HomeV2, which is the
// same behaviour this route had before.
export default function Home() {
  return (
    <>
      {/* Not executed (a data block, not a script), so the CSP nonce isn't needed. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd()).replace(/</g, "\\u003c") }}
      />
      <HomeV2 />
      <ChecklistPopup path="/" />
    </>
  );
}
