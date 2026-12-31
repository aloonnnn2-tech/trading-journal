"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_PALETTE, PALETTE_IDS, PALETTE_KEY, PALETTES, type PaletteId } from "@/lib/theme/palettes";
import { choiceClass } from "@/components/ui/choice";

// <html data-palette> is the one source of truth for what is showing.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-palette"] });
  return () => observer.disconnect();
}
const current = () => (document.documentElement.dataset.palette ?? DEFAULT_PALETTE) as PaletteId;

export function applyPalette(id: PaletteId) {
  document.documentElement.dataset.palette = id;
  try {
    localStorage.setItem(PALETTE_KEY, id);
  } catch {
    // Storage blocked: it still applies until the next page load.
  }
}

export function PalettePicker({ disabled, onPick }: { disabled: boolean; onPick: (id: PaletteId, before: PaletteId) => void }) {
  const shown = useSyncExternalStore(subscribe, current, () => null);
  return (
    <div role="radiogroup" aria-label="Colors" className="flex flex-wrap gap-2">
      {PALETTE_IDS.map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={shown === id}
          disabled={disabled}
          onClick={() => onPick(id, current())}
          className={`flex items-center gap-2 disabled:opacity-50 ${choiceClass(shown === id)}`}
        >
          <span
            aria-hidden
            className="h-4 w-4 rounded-full border border-zinc-400"
            style={{ background: `linear-gradient(135deg, ${PALETTES[id].background} 50%, ${PALETTES[id].main} 50%)` }}
          />
          {PALETTES[id].name}
        </button>
      ))}
    </div>
  );
}
