import type { ReactNode } from "react";

// One homepage section: a short coloured rule, then the section. `tint` puts it
// on the palette's raised surface, so the page isn't one flat sheet (Alon,
// 2026-12-31: "add more life or color"). The band owns the vertical rhythm, so sections carry no outer
// padding.
export function Band({ children, tint = false }: { children: ReactNode; tint?: boolean }) {
  return (
    <div className={`pt-12 pb-16 sm:pt-16 sm:pb-24 ${tint ? "bg-band-raised" : ""}`}>
      <div aria-hidden className="mx-auto w-full max-w-[77rem] px-6 sm:px-10">
        <div className="w-16 border-t-[3px] border-primary" />
      </div>
      <div className="pt-6 sm:pt-8">{children}</div>
    </div>
  );
}
