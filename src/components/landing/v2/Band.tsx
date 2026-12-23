import type { ReactNode } from "react";

// A full-width section band, alternating base and raised down the homepage.
// Raised is one flat step of the same gray, with a hairline along each edge.
// The band owns the vertical rhythm, so sections carry no outer padding.
export function Band({ tone, children }: { tone: "base" | "raised"; children: ReactNode }) {
  return (
    <div className={`py-16 sm:py-20 ${tone === "raised" ? "border-y border-subtle bg-band-raised" : ""}`}>
      {children}
    </div>
  );
}
