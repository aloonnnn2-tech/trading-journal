import { DEFAULT_PALETTE, PALETTE_IDS, PALETTE_KEY, type PaletteId } from "@/lib/theme/palettes";

/**
 * Sets <html data-palette> before first paint, so a page never flashes another
 * palette. The account's choice wins and is copied to this browser, so signed-
 * out pages match; then this browser's own; then the default. `?colors=forest`
 * previews one for that page load only and is never saved.
 *
 * Nonced for the same reason as DesignFlagScript.
 */
export function PaletteScript({ nonce, saved }: { nonce: string | undefined; saved: PaletteId | null }) {
  const script = `(function(){try{
var ids=${JSON.stringify(PALETTE_IDS)},key=${JSON.stringify(PALETTE_KEY)},saved=${JSON.stringify(saved)};
var q=(/[?&]colors=([a-z]+)/.exec(location.search)||[])[1],stored=null;
try{if(saved)localStorage.setItem(key,saved);stored=localStorage.getItem(key)}catch(e){}
var p=[q,saved,stored].filter(function(x){return ids.indexOf(x)>=0})[0]||${JSON.stringify(DEFAULT_PALETTE)};
document.documentElement.dataset.palette=p;
}catch(e){}})()`;
  return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: script }} />;
}
