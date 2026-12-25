"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useAccountThemeToggle } from "@/components/preferences/preferences-provider";
import { useEffect, useState } from "react";
import {
  BarChart3,
  ClipboardCheck,
  FileText,
  Flag,
  HeartPulse,
  HelpCircle,
  LayoutDashboard,
  Layers,
  List,
  MessageSquare,
  Moon,
  Percent,
  ScanSearch,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  UserCircle,
  type LucideIcon,
} from "lucide-react";
import { authApi } from "@/lib/auth/client-api";
import { endSession } from "@/lib/tracking/useAnalytics";
import { BrandMark } from "@/components/brand-mark";
import { PUBLIC_PATHS } from "@/lib/public-paths";
import { startTour } from "@/components/tour/tour-overlay";
import { NAV_GROUPS, PRIMARY_LINKS, navLinkTourId, type NavLink } from "@/lib/nav/links";
import { PendingLinkHint } from "@/components/nav/pending-link-hint";

// The menu's links live in src/lib/nav/links.ts, shared with the guided tour.

/** The guided tours, shared by the help menu (>=1000px) and the account menu
 *  (below it), so the two cannot drift apart. */
function TourButtons({ isPaid, onPick }: { isPaid: boolean; onPick: () => void }) {
  return (
    <>
      <button
        onClick={() => {
          onPick();
          startTour("basics");
        }}
        className="block w-full px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
      >
        <span className="block text-[13px] font-medium text-zinc-900 dark:text-zinc-50">
          Getting started
        </span>
        <span className="block text-[11px] text-zinc-500">
          Log a trade and meet the core of the app. Nine steps, about two minutes
        </span>
      </button>
      <button
        onClick={() => {
          onPick();
          startTour("features");
        }}
        className="block w-full px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
      >
        <span className="block text-[13px] font-medium text-zinc-900 dark:text-zinc-50">
          The full toolkit
        </span>
        <span className="block text-[11px] text-zinc-500">
          The free features the core tour walked past: import, export, cash, goals, emotions,
          fields, fees. Seven steps
        </span>
      </button>
      {isPaid && (
        <button
          onClick={() => {
            onPick();
            startTour("paid");
          }}
          className="block w-full px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <span className="block text-[13px] font-medium text-zinc-900 dark:text-zinc-50">
            Paid features
          </span>
          <span className="block text-[11px] text-zinc-500">
            Only what the paid plan unlocks. Ten steps
          </span>
        </button>
      )}
    </>
  );
}

/** A link is active on its own page and on anything nested under it. */
function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + "/");
}

const ICONS: Record<string, LucideIcon> = {
  "/dashboard": LayoutDashboard,
  "/trades": List,
  "/strategies": Layers,
  "/analytics": BarChart3,
  "/insights": ScanSearch,
  "/goals": Flag,
  "/reports": FileText,
  "/emotions": HeartPulse,
  "/ask": MessageSquare,
  "/reviews": ClipboardCheck,
  "/fields": SlidersHorizontal,
  "/commissions": Percent,
  "/settings": Settings,
};

/** One line of the side menu. Between 640 and 1000px only its icon shows. */
function NavItem({ link, active }: { link: NavLink; active: boolean }) {
  const Icon = ICONS[link.href] ?? List;
  return (
    <Link
      href={link.href}
      data-tour-id={navLinkTourId(link.href)}
      aria-current={active ? "page" : undefined}
      title={link.hint ? `${link.label}: ${link.hint}` : link.label}
      className={`relative flex h-8 items-center justify-center gap-2.5 rounded-md px-2 text-[13px] nav:justify-start ${
        active
          ? "bg-zinc-200 font-medium text-zinc-900 dark:bg-zinc-800 dark:text-zinc-50"
          : "text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-50"
      }`}
    >
      <Icon className={`h-4 w-4 shrink-0 ${active ? "text-primary" : ""}`} strokeWidth={1.75} aria-hidden />
      <span className="sr-only nav:not-sr-only">{link.label}</span>
      <PendingLinkHint className="rounded-md" />
    </Link>
  );
}

export function NavBar({ isAdmin = false, isPaid = false }: { isAdmin?: boolean; isPaid?: boolean }) {
  const pathname = usePathname();
  const [helpOpen, setHelpOpen] = useState(false);
  const { resolvedTheme } = useTheme();
  // Saves to the account too, so every browser signed in matches.
  const toggleTheme = useAccountThemeToggle();
  const [accountOpen, setAccountOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Menus close when the page you picked ARRIVES, not on the click. Closing
  // on the click took the clicked item -- and its loading hint -- off the
  // screen at once, so for the second or two the server took to build the
  // page nothing said the click had worked, and people clicked again
  // (measured on the live site, 2026-10-16). Clicking the page you are
  // already on still closes at once: there is no navigation to wait for.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setAccountOpen(false);
    setHelpOpen(false);
  }

  // Standard next-themes hydration guard: resolvedTheme is unknown on the
  // server, so the theme icon only renders once mounted on the client.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  // Dismissing an open group menu. Both listeners are attached only while a
  // menu is actually open, so the app is not holding document-level handlers
  // for the 99% of the time nothing is expanded.
  useEffect(() => {
    if (!helpOpen && !accountOpen) return;

    function onPointerDown(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      // `closest` rather than a ref: the menu and its button are siblings
      // inside the same relative wrapper, so one check covers both and a
      // click on the button still toggles rather than double-firing.
      if (target?.closest("[data-nav-group]")) return;
      setHelpOpen(false);
      setAccountOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setHelpOpen(false);
        setAccountOpen(false);
      }
    }

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [helpOpen, accountOpen]);

  useEffect(() => {
    if (PUBLIC_PATHS.includes(pathname)) return;
    if (localStorage.getItem("tz-synced") === "1") return;
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    fetch("/api/settings/timezone", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timezone }),
    })
      .then((res) => {
        if (res.ok) localStorage.setItem("tz-synced", "1");
      })
      .catch(() => {
        // Best-effort — day-of-week insights just fall back to UTC until this succeeds.
      });
  }, [pathname]);

  if (PUBLIC_PATHS.includes(pathname)) {
    return null;
  }

  async function handleSignOut() {
    // Before anything else: the analytics session belongs to the account that
    // is signing out, and sessionStorage would otherwise carry its id into
    // whoever signs in next in this tab.
    endSession();
    try {
      // On the server: the HttpOnly cookie can only be cleared there.
      await authApi.signOut();
    } catch {
      // Still navigate away even if the network call failed -- better
      // than leaving the user stuck on the current page looking
      // logged-in with no way to tell sign-out didn't complete.
    }
    // A real navigation, not router.push+refresh() -- that combo is the
    // same racy client-router pattern that caused the sign-in blank-screen
    // bug (see sign-in/page.tsx): the two calls can abort each other and
    // leave the transition stuck, which is why sign-out sometimes needed a
    // second click to actually take effect.
    window.location.href = "/";
  }

  return (
    // A side menu from `sm` up (icons only until 1000px), a slim top bar on a
    // phone, where the pages live in the bottom tab bar. globals.css reads
    // data-app-nav to keep the page clear of it. print:hidden so a printed
    // report is the document alone.
    <header
      data-app-nav
      className="sticky top-0 z-40 flex items-center justify-between border-b border-subtle bg-background px-4 sm:fixed sm:inset-y-0 sm:left-0 sm:w-[var(--app-nav-w)] sm:flex-col sm:items-stretch sm:justify-start sm:border-b-0 sm:border-r sm:bg-band-raised sm:px-0 print:hidden"
    >
      <Link
        href="/dashboard"
        className="flex h-[3.25rem] shrink-0 items-center gap-2.5 text-sm font-semibold tracking-tight text-zinc-900 sm:justify-center nav:justify-start nav:px-4 dark:text-zinc-50"
      >
        <BrandMark className="h-6 w-6" />
        <span className="sm:sr-only nav:not-sr-only">Trading Lenz</span>
      </Link>

      <nav className="hidden min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-2 [scrollbar-width:thin] sm:flex">
        {PRIMARY_LINKS.map((link) => (
          <NavItem key={link.href} link={link} active={isActive(pathname, link.href)} />
        ))}
        {NAV_GROUPS.map((group) => (
          <div key={group.label} role="group" aria-label={group.label} className="mt-2 flex flex-col gap-0.5 border-t border-subtle pt-2 nav:mt-3 nav:border-t-0 nav:pt-0">
            <p className="hidden px-2 pb-1 text-xs text-zinc-500 nav:block">{group.label}</p>
            {group.links.map((link) => (
              <NavItem key={link.href} link={link} active={isActive(pathname, link.href)} />
            ))}
          </div>
        ))}
      </nav>

      <div className="flex shrink-0 items-center gap-1 sm:flex-col sm:border-t sm:border-subtle sm:p-2 nav:flex-row">
          {/* Only rendered for an admin, so its presence is itself the
              "you have admin rights" signal, and it's the only way into
              /admin/analytics short of typing the URL. */}
          {isAdmin && (
            <Link
              href="/admin/analytics"
              title="Admin analytics"
              className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                pathname.startsWith("/admin")
                  ? "bg-zinc-200 text-zinc-900 dark:bg-white/10 dark:text-zinc-50"
                  : "text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              <span className="sr-only">Admin</span>
            </Link>
          )}
          {/* Two tours, not one. The signup walkthrough covers logging a
              trade; the feature tour covers everything the app grew after
              that, and is only worth taking once there are trades to look at.
              Hiding the second one behind the same icon is what stopped a new
              user ever discovering Goals, Reports or AI Reviews existed. */}
          <div data-nav-group className="relative hidden nav:block">
            <button
              onClick={() => setHelpOpen((open) => !open)}
              title="Guided tours"
              data-tour-id="nav-help"
              aria-expanded={helpOpen}
              aria-haspopup="true"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            {helpOpen && (
              <div className="absolute bottom-full left-0 z-50 mb-1 w-72 overflow-hidden rounded-xl border border-zinc-200 bg-white py-1 shadow-lg dark:border-subtle dark:bg-card">
                <TourButtons isPaid={isPaid} onPick={() => setHelpOpen(false)} />
              </div>
            )}
          </div>
          <button
            onClick={() => void toggleTheme()}
            title="Toggle theme"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            {mounted && (resolvedTheme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />)}
          </button>
          {/* The account menu. Between 640 and 1000px, and on a phone, it also
              holds the guided tours. nav-account is on the wrapper because
              the button already carries nav-help. */}
          <div data-nav-group data-tour-id="nav-account" className="relative nav:order-first nav:mr-auto">
            <button
              type="button"
              onClick={() => setAccountOpen((open) => !open)}
              title="Account"
              aria-label="Account menu"
              // The basics tour ends on "replay this any time from here",
              // pointed at nav-help. Below 1000px the help button is hidden
              // and the tours live in this menu, so this button is "here".
              // It comes after the help button in the markup, and the tour
              // takes the first *visible* match (findTarget in
              // tour-overlay.tsx), so above 1000px the help button still wins.
              data-tour-id="nav-help"
              aria-expanded={accountOpen}
              aria-haspopup="true"
              className={`flex h-8 w-8 items-center justify-center gap-2 rounded-lg nav:w-auto nav:px-2 ${
                isActive(pathname, "/account")
                  ? "bg-zinc-100 text-zinc-900 dark:bg-white/10 dark:text-zinc-50"
                  : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              }`}
            >
              <UserCircle className="h-4 w-4" />
              <span className="hidden text-[13px] nav:inline">Account</span>
            </button>
            {accountOpen && (
              <div className="absolute right-0 top-full z-50 mt-0.5 w-72 sm:bottom-0 sm:left-full sm:right-auto sm:top-auto sm:ml-2 overflow-hidden rounded-xl border border-zinc-200 bg-white py-1 shadow-lg dark:border-subtle dark:bg-card">
                <Link
                  href="/account"
                  onClick={() => pathname === "/account" && setAccountOpen(false)}
                  className="relative block px-3 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <PendingLinkHint className="rounded-md" />
                  <span className="block text-[13px] font-medium text-zinc-900 dark:text-zinc-50">
                    Account
                  </span>
                  <span className="block text-[11px] text-zinc-500">
                    Plan, AI keys, data export, deletion
                  </span>
                </Link>
                <Link
                  href="/review?from=account_menu"
                  data-track="nav-review"
                  onClick={() => pathname === "/review" && setAccountOpen(false)}
                  className="relative block px-3 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <PendingLinkHint className="rounded-md" />
                  <span className="block text-[13px] font-medium text-zinc-900 dark:text-zinc-50">
                    Rate Trading Lenz
                  </span>
                  <span className="block text-[11px] text-zinc-500">1–5 stars and a comment, any time</span>
                </Link>
                <Link
                  href={`/help?from=${encodeURIComponent(pathname)}`}
                  data-track="nav-help"
                  onClick={() => setAccountOpen(false)}
                  className="relative block px-3 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <PendingLinkHint className="rounded-md" />
                  <span className="block text-[13px] font-medium text-zinc-900 dark:text-zinc-50">Get help</span>
                  <span className="block text-[11px] text-zinc-500">Ask us anything, we reply by email</span>
                </Link>

                {/* Only below the nav breakpoint, where these are not in the
                    bar. Hidden with CSS rather than a width check in JS so
                    the server and the client render the same markup. */}
                <div className="nav:hidden">
                  <div className="my-1 border-t border-zinc-200 dark:border-subtle" />
                  <p
                    className="px-3 pb-1 pt-1.5 text-xs text-zinc-400 dark:text-zinc-500"
                  >
                    Guided tours
                  </p>
                  <TourButtons isPaid={isPaid} onPick={() => setAccountOpen(false)} />
                </div>

                <div className="my-1 border-t border-zinc-200 dark:border-subtle" />
                <button
                  onClick={handleSignOut}
                  className="block w-full px-3 py-2 text-left text-[13px] font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
      </div>
    </header>
  );
}
