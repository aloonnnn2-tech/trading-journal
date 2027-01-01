// The colour palettes a user can pick on Settings (src/styles/palettes.css).
// Plain data: the server layout, the pre-paint script and the picker all read
// this one list.

export const PALETTE_IDS = ["classic", "midnight", "forest", "petrol"] as const;
export type PaletteId = (typeof PALETTE_IDS)[number];

export const DEFAULT_PALETTE: PaletteId = "classic";

/** localStorage key; also listed on /cookies. */
export const PALETTE_KEY = "tl-palette";

export const PALETTES: Record<PaletteId, { name: string; background: string; main: string }> = {
  midnight: { name: "Midnight", background: "#0b1324", main: "#fbb53c" },
  forest: { name: "Forest", background: "#0c1b18", main: "#ffad74" },
  petrol: { name: "Petrol", background: "#07191f", main: "#5fd4f4" },
  classic: { name: "Classic", background: "#101010", main: "#fafafa" },
};
