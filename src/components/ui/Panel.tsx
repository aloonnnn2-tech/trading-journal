import type { HTMLAttributes } from "react";

/** A group of content with no title bar of its own. Straight inside a page it
 *  is a pane of its own and gets a pane's padding (globals.css, .panel). */
export function Panel({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`panel min-w-0 ${className}`} {...props} />;
}
