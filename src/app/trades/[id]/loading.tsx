import { SkeletonBar, SkeletonSection, SkeletonPage } from "@/components/route-skeleton";

// Shown while a trade's page loads -- most often right after Quick trade
// creates one, where a slow first load used to look like nothing happened.
// Mirrors the page: back link, the trade's header fields, then its panels.
export default function TradeLoading() {
  return (
    <SkeletonPage>
      <SkeletonBar className="h-4 w-24" />
      <SkeletonSection className="h-40" />
      <SkeletonSection className="h-96" />
      <SkeletonSection className="h-40" />
    </SkeletonPage>
  );
}
