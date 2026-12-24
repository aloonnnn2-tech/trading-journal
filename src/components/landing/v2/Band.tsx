import type { ReactNode } from "react";

// One homepage section: a heavy rule across the content width, then the
// section. The page is one sheet, the same as Dashboard and Analytics, so the
// rule and the space around it do the separating -- not alternating
// backgrounds. The band owns the vertical rhythm, so sections carry no outer
// padding.
export function Band({ children }: { children: ReactNode }) {
  return (
    <div className="pb-16 sm:pb-24">
      <div aria-hidden className="mx-auto w-full max-w-[77rem] px-6 sm:px-10">
        <div className="border-t-2 border-zinc-900 dark:border-zinc-100" />
      </div>
      <div className="pt-6 sm:pt-8">{children}</div>
    </div>
  );
}
