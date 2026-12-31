import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PALETTE_IDS, PALETTES } from "./palettes";

// Reads the stylesheets themselves, like tokens.test.ts: every palette has
// both themes, leaves profit and loss alone, and passes WCAG AA.

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8").replace(/\r\n/g, "\n");
const css = read("styles", "palettes.css");
const base = read("app", "globals.css");

function tokens(source: string, selector: string): Record<string, string> {
  const start = source.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`no ${selector} block`);
  const body = source.slice(start, source.indexOf("\n}", start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const s = parseInt(hex.slice(i, i + 2), 16) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const COLOURED = PALETTE_IDS.filter((id) => id !== "classic");

describe.each(COLOURED)("the %s palette", (id) => {
  const light = tokens(css, `html[data-palette="${id}"]`);
  const dark = tokens(css, `html.dark[data-palette="${id}"]`);

  it("sets the same tokens in both themes, never profit or loss", () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
    expect(Object.keys(light).filter((k) => /profit|loss|chart-(pos|neg)/.test(k))).toEqual([]);
  });

  it("keeps text, links and P/L figures readable on every surface", () => {
    for (const [theme, own] of [[light, tokens(base, ":root")], [dark, tokens(base, ".dark")]] as const) {
      const inks = {
        ...Object.fromEntries(["--foreground", "--color-zinc-400", "--color-zinc-500", "--color-zinc-600", "--color-primary", "--color-second"].map((k) => [k, theme[k]])),
        profit: own["--color-profit"],
        loss: own["--color-loss"],
      };
      for (const surface of ["--background", "--color-card", "--band-raised"]) {
        for (const [name, ink] of Object.entries(inks)) {
          expect(contrast(ink, theme[surface]), `${name} on ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("keeps button labels readable, hovered too", () => {
    for (const theme of [light, dark]) {
      for (const k of ["--color-main", "--color-main-hover"]) {
        expect(contrast(theme["--color-main-ink"], theme[k])).toBeGreaterThanOrEqual(4.5);
      }
    }
    // Blue-style buttons are `bg-primary text-white dark:text-zinc-950`.
    for (const k of ["--color-primary", "--color-primary-hover"]) {
      expect(contrast("#ffffff", light[k])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark["--color-zinc-950"], dark[k])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("shows its real colours in the picker", () => {
    expect(PALETTES[id].background).toBe(dark["--background"]);
    expect(PALETTES[id].main).toBe(dark["--color-main"]);
  });
});
