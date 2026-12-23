import type { FeaturedReview } from "@/lib/reviews/types";
import { shownName } from "@/lib/reviews/types";
import { Stars } from "@/components/reviews/StarInput";
import { SectionHeadline } from "./SectionHeadline";

// Real reviews only (docs/design-audit.md: "no testimonials until real ones
// exist"). Every card is a review a user wrote, allowed to be shown, and that
// Alon picked in Admin -> Reviews: 4-5 stars with a quote. No average, no
// count -- selected reviews can't stand for all of them, and the note says
// they are selected. With none picked yet, nothing shows. The
// link to leave one is in the footer.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

export function Reviews({ reviews }: { reviews: FeaturedReview[] }) {
  if (reviews.length === 0) return null;

  return (
    <section aria-labelledby="reviews-heading" className="pt-16">
      <SectionHeadline id="reviews-heading">From people using Trading Lenz</SectionHeadline>
      <div className="mx-auto -mt-6 max-w-[77rem] px-6 sm:px-10">
        <p className="mb-6 text-sm text-zinc-500 dark:text-zinc-400">Selected reviews, shared with permission.</p>
        <ul className="flex flex-wrap gap-4">
          {reviews.slice(0, 6).map((r, i) => (
            <li
              key={`${r.reviewedAt}-${i}`}
              className="flex w-full flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-5 dark:border-subtle dark:bg-card sm:w-[calc(50%-0.5rem)] lg:w-[calc((100%-2rem)/3)]"
            >
              <Stars rating={r.rating} />
              <blockquote className="line-clamp-6 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                &ldquo;{r.comment}&rdquo;
              </blockquote>
              <p className="mt-auto text-xs text-zinc-500">
                <span className="font-medium text-zinc-700 dark:text-zinc-300">{shownName(r.displayName)}</span>
                {month(r.reviewedAt) && <> &middot; {month(r.reviewedAt)}</>}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
