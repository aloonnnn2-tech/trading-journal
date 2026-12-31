/**
 * The main button: Quick trade and Add trade in the app, and the call to
 * action on public pages. The palette's own colour (src/styles/palettes.css);
 * black or white on the classic one.
 */
export const MAIN_BUTTON =
  "bg-main font-medium text-main-ink hover:bg-main-hover";

// Two ways to show "this one is picked", used everywhere. The line is blue,
// the words stay neutral.

/** One of a row of views (put them in a flex row with gap-5). */
export function tabClass(active: boolean): string {
  return `whitespace-nowrap border-b-2 pb-2 pt-1 text-sm transition-colors ${
    active
      ? "border-primary font-medium text-zinc-900 dark:text-zinc-50"
      : "border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-50"
  }`;
}

/** One of several answers in a form. */
export function choiceClass(active: boolean): string {
  return `rounded-lg border px-3 py-1.5 text-sm transition-colors ${
    active
      ? "border-primary font-medium text-zinc-900 dark:text-zinc-50"
      : "border-zinc-300 text-zinc-600 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-500"
  }`;
}
