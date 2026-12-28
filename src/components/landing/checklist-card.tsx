"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { MAIN_BUTTON } from "@/components/ui/choice";
import {
  CHECKLIST_PATH,
  HONEYPOT_FIELD,
  MAX_EMAIL_LENGTH,
  SEEN_KEY,
  type PopupPath,
} from "@/lib/checklist-popup/constants";
import { shouldShow } from "@/lib/checklist-popup/timing";

// A small card in the corner, not a window over the page: nothing behind it
// is covered, dimmed or blocked, and it doesn't take the keyboard. Shown once
// per browser, ever (src/lib/checklist-popup/timing.ts says when). Closing it
// is the X, "No thanks" or Escape.
//
// Whether it is switched on (email_settings, 0086) is asked only at the moment
// it would appear, so it costs an ordinary page view nothing.

type Status = "idle" | "sending" | "done" | "invalid" | "limited" | "error";

const PROBLEM: Partial<Record<Status, string>> = {
  invalid: "That doesn’t look like an email address.",
  limited: "That’s a few too many tries. Wait a while and try again.",
  error: "Couldn’t save that. Try again.",
};

/** True when storage is blocked too: better never than on every page. */
function alreadySeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) !== null;
  } catch {
    return true;
  }
}

function isBusy(): boolean {
  const el = document.activeElement;
  return Boolean(el?.matches("input, textarea, select") || document.querySelector('[aria-modal="true"]'));
}

export function ChecklistCard({ path }: { path: PopupPath }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [emailed, setEmailed] = useState(false);
  const checklistLink = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (alreadySeen()) return;
    const phone = !window.matchMedia("(min-width: 768px) and (hover: hover)").matches;
    let seconds = 0;
    let scrolled = 0;
    let leaving = false;
    let stopped = false;

    const check = async () => {
      if (stopped || !shouldShow({ seconds, scrolled, phone, leaving, busy: isBusy() })) return;
      stop();
      const on = await fetch("/api/checklist")
        .then((r) => r.json() as Promise<{ on?: boolean }>)
        .then((r) => r.on === true, () => false);
      // Read again: another tab may have shown it meanwhile.
      if (!on || unmounted || alreadySeen()) return;
      try {
        localStorage.setItem(SEEN_KEY, "1");
      } catch {
        return;
      }
      setOpen(true);
    };
    const onScroll = () => {
      const room = document.documentElement.scrollHeight - window.innerHeight;
      if (room > 0) scrolled = Math.max(scrolled, window.scrollY / room);
    };
    const onLeave = (e: MouseEvent) => {
      if (e.clientY > 0) return;
      leaving = true;
      void check();
      leaving = false;
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      seconds++;
      void check();
    }, 1000);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.documentElement.addEventListener("mouseleave", onLeave);

    let unmounted = false;
    function stop() {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("scroll", onScroll);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    }
    return () => {
      unmounted = true;
      stop();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // The form they were in is gone, so put the keyboard on what replaced it.
  useEffect(() => {
    if (status === "done") checklistLink.current?.focus();
  }, [status]);

  if (!open) return null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setStatus("sending");
    try {
      const res = await fetch("/api/checklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(data.get("email") ?? ""),
          path,
          [HONEYPOT_FIELD]: String(data.get(HONEYPOT_FIELD) ?? ""),
        }),
      });
      if (res.ok) setEmailed(((await res.json()) as { emailed?: boolean }).emailed === true);
      setStatus(res.ok ? "done" : res.status === 400 ? "invalid" : res.status === 429 ? "limited" : "error");
    } catch {
      setStatus("error");
    }
  }

  const problem = PROBLEM[status];
  return (
    <aside
      aria-labelledby="checklist-offer"
      data-testid="checklist-popup"
      className="fixed inset-x-3 bottom-3 z-40 rounded-xl border border-zinc-200 bg-white p-5 shadow-xl motion-safe:animate-[checklist-in_250ms_ease-out] dark:border-zinc-700 dark:bg-zinc-900 sm:left-auto sm:right-5 sm:bottom-5 sm:w-[360px] print:hidden"
    >
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-label="Close"
        className="absolute right-1.5 top-1.5 flex h-11 w-11 items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
      >
        <X className="h-5 w-5" aria-hidden />
      </button>

      {status === "done" ? (
        <div role="status">
          <h2 id="checklist-offer" className="pr-10 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Your checklist is ready
          </h2>
          {emailed && (
            <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
              We&rsquo;ll email you the link too. If it isn&rsquo;t there in an hour or so, check your spam folder.
            </p>
          )}
          <Link
            ref={checklistLink}
            href={CHECKLIST_PATH}
            className={`mt-4 block rounded-lg px-4 py-2.5 text-center text-sm ${MAIN_BUTTON}`}
          >
            Open the checklist
          </Link>
        </div>
      ) : (
        <>
          <h2 id="checklist-offer" className="pr-10 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Free stop-loss checklist
          </h2>
          <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
            12 quick checks for swing traders: before you enter, while you&rsquo;re in, and after you&rsquo;re out.
          </p>
          <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-2">
            <label htmlFor="checklist-email" className="sr-only">
              Email address
            </label>
            <input
              id="checklist-email"
              name="email"
              type="email"
              required
              maxLength={MAX_EMAIL_LENGTH}
              autoComplete="email"
              placeholder="you@example.com"
              aria-describedby="checklist-problem"
              onChange={() => status !== "sending" && setStatus("idle")}
              className="min-w-0 rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-base text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-primary dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 sm:text-sm"
            />
            {/* Off-screen rather than display:none, which some bots check for. */}
            <input
              type="text"
              name={HONEYPOT_FIELD}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              defaultValue=""
              className="pointer-events-none absolute -left-[9999px] h-px w-px opacity-0"
            />
            <button
              type="submit"
              disabled={status === "sending"}
              className={`rounded-lg px-4 py-2.5 text-sm disabled:opacity-60 ${MAIN_BUTTON}`}
            >
              {status === "sending" ? "One moment…" : "Get the checklist"}
            </button>
            <p id="checklist-problem" aria-live="polite" className={problem ? "text-xs text-loss" : "sr-only"}>
              {problem ?? ""}
            </p>
          </form>
          <p className="mt-2 text-xs text-zinc-500">
            You&rsquo;ll also get two short emails about Trading Lenz. Unsubscribe any time.{" "}
            <Link href="/privacy" className="font-medium text-primary hover:underline">
              Privacy Policy
            </Link>
          </p>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="mt-1 py-1.5 text-sm text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100"
          >
            No thanks
          </button>
        </>
      )}
    </aside>
  );
}
