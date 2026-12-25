import { Page } from "@/components/ui/Page";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserIdFromHeader } from "@/lib/supabase/auth";
import { getMyReview } from "@/lib/reviews/queries";
import { Panel } from "@/components/ui/Panel";
import { ReviewForm } from "@/components/reviews/ReviewForm";

// Rate Trading Lenz: reached from the homepage's "Leave a review" button and
// the account menu. Signed out, sign-in brings you back here (next=/review,
// an allowlisted path -- src/lib/auth/next-path.ts).

export const metadata: Metadata = {
  title: "Rate Trading Lenz",
  robots: { index: false },
};

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const userId = await getUserIdFromHeader();
  if (!userId) redirect("/sign-in?next=/review");
  const { from } = await searchParams;
  const review = await getMyReview(await createClient(), userId);

  return (
    <Page
      title="Rate Trading Lenz"
      description={
        review
            ? "Here is your review. Change anything, or remove it."
            : "1 to 5 stars, and a comment if you like. It helps decide what to improve next."
      }
    >
      <Panel className="max-w-xl">
        <ReviewForm initial={review} source={from === "homepage" ? "homepage" : "account_menu"} />
      </Panel>
    </Page>
  );
}
