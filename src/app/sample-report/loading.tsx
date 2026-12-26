import { SkeletonHeading, SkeletonPage, SkeletonSection } from "@/components/route-skeleton";

export default function SampleReportLoading() {
  return (
    <SkeletonPage>
      <SkeletonHeading />
      <SkeletonSection className="h-44" />
      <SkeletonSection className="h-96" />
    </SkeletonPage>
  );
}
