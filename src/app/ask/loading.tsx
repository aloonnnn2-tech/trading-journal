import { SkeletonSection, SkeletonHeading, SkeletonPage } from "@/components/route-skeleton";

// Shown the moment someone clicks through to Ask, while the server builds
// the page. Without it the old page sat there unchanged for up to a second on
// the live site and the click looked ignored (measured 2026-10-16). Mirrors
// the page: heading, then the conversation area.
export default function AskLoading() {
  return (
    <SkeletonPage>
      <SkeletonHeading />
      <SkeletonSection className="h-[28rem]" />
    </SkeletonPage>
  );
}
