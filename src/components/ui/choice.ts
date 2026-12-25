/**
 * The page's main button, on its toolbar (Quick trade, Add trade): black on
 * light, white on dark, the same height as the quiet buttons beside it.
 */
export const TOOLBAR_MAIN =
  "bg-zinc-900 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-950 dark:hover:bg-zinc-300";

// Two ways to show "this one is picked", used everywhere. Neither is blue:
// blue is for the main button and for links.

/** One of a row of views (put them in a flex row with gap-5). */
export function tabClass(active: boolean): string {
  return `whitespace-nowrap border-b-2 pb-2 pt-1 text-sm transition-colors ${
    active
      ? "border-zinc-900 font-medium text-zinc-900 dark:border-zinc-100 dark:text-zinc-50"
      : "border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-50"
  }`;
}

/** One of several answers in a form. */
export function choiceClass(active: boolean): string {
  return `rounded-lg border px-3 py-1.5 text-sm transition-colors ${
    active
      ? "border-zinc-900 font-medium text-zinc-900 dark:border-zinc-100 dark:text-zinc-50"
      : "border-zinc-300 text-zinc-600 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-500"
  }`;
}
