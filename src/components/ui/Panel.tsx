import type { HTMLAttributes } from "react";

/** A group of content on the page's own background: no box, no fill. What
 *  separates it from its neighbours is the space around it. */
export function Panel({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`min-w-0 ${className}`} {...props} />;
}
