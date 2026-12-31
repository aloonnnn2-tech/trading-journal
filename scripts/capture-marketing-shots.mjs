// Marketing screenshots for the landing page, regenerated from the seeded
// demo account.
//
// Run:  node scripts/capture-marketing-shots.mjs   (dev server on :3000)
//       PORT=3001 node scripts/capture-marketing-shots.mjs
//       PORT=3001 npx tsx scripts/capture-marketing-shots.mjs --dev
//         The DEV project's demo account (seed-demo-account.mjs --dev), for a
//         server started with `npm run dev:devdb`. Refuses production.
//
// AFTERWARDS: delete .next/dev/cache/images and restart the dev server.
// next/image keys its optimised copies on the request URL, and recapturing
// does not change the URL -- so the old picture keeps being served and it
// looks like the capture silently failed. This cost two rounds of confusion.
//
// These are pictures of a UI that keeps changing, which the hand-drawn panels
// in landing/illustrations.tsx never were. Committing the capture script means
// a stale screenshot is one command to fix rather than an afternoon of
// guessing crops.
//
// Screenshots of the features competitors cannot show.
//
// Clips to [data-shot] elements rather than pixel offsets, and captures at 3x
// so a retina browser asking for a 3840-wide candidate has real pixels to
// serve. Auth is a service-role magic link because Turnstile guards the
// password grant (same path as e2e/fixtures/test-user.ts).
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync } from "node:fs";

// Story columns render at ~560 CSS px. Capturing at roughly that width means
// the screenshot is displayed near 1:1 and the app's own 13px text stays
// readable, instead of being scaled down to 5px.
const PORT = process.env.PORT ?? 3000;
const BASE = `http://localhost:${PORT}`;
const WIDE = 1500;
const NARROW = 700;
if (process.argv.includes("--dev")) {
  const { loadDevProject } = await import("../src/lib/env/dev-project.ts");
  const dev = loadDevProject(process.cwd());
  process.env.NEXT_PUBLIC_SUPABASE_URL = dev.url;
  process.env.SUPABASE_SERVICE_ROLE_KEY = dev.serviceRoleKey;
} else {
  process.loadEnvFile(".env.local");
}

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } });

// Each entry: where to go, which element to clip to, and how much breathing
// room to leave around it.
const SHOTS = [
  { route: "/insights",  shot: "edge",           file: "edge",      pad: 0, vw: WIDE },
  { route: "/insights",  shot: "patterns",       file: "patterns",  pad: 0 },
  { route: "/insights",  shot: "mistakes",       file: "mistakes",  pad: 0, rows: 7 },
  { route: "/analytics", shot: "excursion",      file: "excursion", pad: 0, hide: "button", rows: 2 },
  { route: "TRADE",      shot: "plan-adherence", file: "plan",      pad: 0 },
];

// Whole pages for the homepage's "What's included" rows: 1200x750 at 2x, the
// width a small laptop shows. STRATEGY is the first strategy that has rules.
const PAGES = [
  { route: "/dashboard",  file: "dashboard" },
  { route: "/trades",     file: "trades" },
  { route: "STRATEGY",    file: "strategies" },
  { route: "/emotions",   file: "emotions" },
];

// --only=plan,trades retakes just those files.
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",");
const wanted = (list) => list.filter((s) => !only || only.includes(s.file));

mkdirSync("public/screenshots", { recursive: true });
const b = await chromium.launch();

// Find a closed trade that is tagged with a strategy, so the plan-adherence
// panel has rules to show rather than its empty state.
async function newPage(vw = NARROW, theme = "light", height = 1100, scale = 3) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: "demo@tradinglens.app" });
  if (error) throw new Error(error.message);
  const ctx = await b.newContext({ viewport: { width: vw, height }, deviceScaleFactor: scale, reducedMotion: "reduce" });
  await ctx.addInitScript((t) => { try {
    localStorage.removeItem("tl-design"); localStorage.setItem("theme", t); localStorage.setItem("tl-tour-seen","1");
  } catch {} }, theme);
  const p = await ctx.newPage();
  await p.goto(`${BASE}/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink&next=/dashboard`,
    { waitUntil: "domcontentloaded", timeout: 60000 });
  // Opening the link spends nothing; the button does (src/app/auth/confirm).
  await p.getByRole("button", { name: "Confirm my email" }).click();
  await p.waitForURL(/\/dashboard/, { timeout: 60000 });
  // Neither the dev server's badge nor the one-time tour offer belongs in a picture.
  await ctx.addInitScript(() => addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = 'nextjs-portal, [aria-label="Paid plan tour offer"] { display: none !important; }';
    document.head.append(style);
  }));
  return { ctx, p };
}

let tradeHref = null;
if (!only || only.includes("plan")) {
  const { ctx, p } = await newPage(WIDE);
  await p.goto(BASE + "/trades", { waitUntil: "domcontentloaded", timeout: 60000 });
  await p.waitForTimeout(2500);
  const candidates = await p.evaluate(() => [...document.querySelectorAll("tbody tr")]
    .filter(r => /closed/i.test(r.children[1]?.textContent ?? "")
      && (r.children[3]?.textContent ?? "").trim().length > 2)
    .map(r => r.querySelector("a[href^='/trades/']")?.getAttribute("href"))
    .filter(Boolean).slice(0, 40));
  for (const href of candidates) {
    await p.goto(BASE + href, { waitUntil: "domcontentloaded", timeout: 60000 });
    await p.waitForTimeout(1500);
    const info = await p.evaluate(() => {
      const el = document.querySelector('[data-shot="plan-adherence"]');
      if (!el) return null;
      const t = el.textContent ?? "";
      const m = t.match(/Plan adherence:\s*(\d+)\s*\/\s*(\d+)/);
      return m ? { passed: +m[1], total: +m[2], len: t.length } : null;
    });
    // At least one rule broken, and short enough not to wrap into a wall.
    if (info && info.total >= 2 && info.passed < info.total && info.len < 300) { tradeHref = href; break; }
  }
  console.log("trade for plan-adherence:", tradeHref);
  await ctx.close();
}

for (const theme of ["light", "dark"]) {
  const { ctx, p } = await newPage(1200, theme, 750, 2);
  for (const s of wanted(PAGES)) {
    let route = s.route;
    if (route === "STRATEGY") {
      await p.goto(BASE + "/strategies", { waitUntil: "load", timeout: 60000 });
      route = await p.locator('a[href^="/strategies?strategy="]').first().getAttribute("href");
    }
    await p.goto(BASE + route, { waitUntil: "load", timeout: 60000 });
    await p.waitForTimeout(2500);
    if (s.route === "STRATEGY") {
      await p.getByText("Plan rules", { exact: false }).first().evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - 100));
      await p.waitForTimeout(400);
    }
    const file = theme === "dark" ? `${s.file}-dark` : s.file;
    await p.screenshot({ path: `public/screenshots/${file}.png` });
    console.log(file);
  }
  await ctx.close();
}

for (const s of wanted(SHOTS)) for (const theme of ["light", "dark"]) {
  const route = s.route === "TRADE" ? tradeHref : s.route;
  if (!route) { console.log(s.file, "SKIPPED (no trade found)"); continue; }
  const file = theme === "dark" ? `${s.file}-dark` : s.file;
  const { ctx, p } = await newPage(s.vw ?? NARROW, theme);
  await p.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 60000 });
  await p.waitForLoadState("load").catch(()=>{});
  await p.waitForTimeout(3000);
  // Hide interactive controls for the capture only. A "Recalculate" button is
  // meaningful in the app and meaningless in a still, where it just eats
  // vertical space and invites a click that cannot happen.
  if (s.hide) await p.addStyleTag({ content: `[data-shot="${s.shot}"] ${s.hide} { display: none !important; }` });
  const el = await p.$(`[data-shot="${s.shot}"]`);
  if (!el) { console.log(s.file, "NOT FOUND on", route); await ctx.close(); continue; }
  // scrollIntoViewIfNeeded parks the panel underneath the sticky nav bar, so
  // the nav ends up baked into the crop. Scroll by document position with the
  // nav height subtracted instead.
  await p.evaluate(({ sel, pad }) => {
    const node = document.querySelector(`[data-shot="${sel}"]`);
    // From 640px up the nav is a side menu; what sticks to the top is the
    // page's 48px toolbar.
    const bar = document.querySelector("header")?.getBoundingClientRect();
    const nav = !bar ? 0 : bar.width < innerWidth ? 48 : bar.height;
    const top = node.getBoundingClientRect().top + window.scrollY;
    window.scrollTo(0, Math.max(0, top - nav - pad - 8));
  }, { sel: s.shot, pad: s.pad });
  await p.waitForTimeout(900);
  const box = await el.boundingBox();
  let h = box.height + s.pad * 2;
  if (s.rows) {
    // Cut after a whole number of rows, so the crop never ends halfway
    // through one.
    const cut = await p.evaluate(({ sel, rows }) => {
      const node = document.querySelector(`[data-shot="${sel}"]`);
      // Every row of these panels is a hairline-topped block with this padding.
      const kids = [...node.querySelectorAll('div.border-t:is(.py-3, .py-2\\.5)')];
      const target = kids[Math.min(rows, kids.length) - 1];
      return target ? target.getBoundingClientRect().bottom : null;
    }, { sel: s.shot, rows: s.rows });
    if (cut) h = cut - (box.y - s.pad) + s.pad;
  }
  await p.screenshot({ path: `public/screenshots/${file}.png`, clip: {
    x: Math.max(0, box.x - s.pad), y: Math.max(0, box.y - s.pad),
    width: box.width + s.pad * 2, height: h } });
  console.log(file.padEnd(16), `${Math.round(box.width)}x${Math.round(box.height)} css  ->  ${Math.round((box.width+s.pad*2)*3)}px wide @3x`);
  await ctx.close();
}
await b.close();
