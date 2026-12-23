import { hasTicker, NO_TICKER } from "@/lib/trades/ticker-label";

/** A trade's ticker, or a muted "No ticker yet". */
export function Ticker({ children }: { children: string | null | undefined }) {
  if (hasTicker(children)) return <span className="uppercase">{children}</span>;
  return <span className="font-normal normal-case text-zinc-500">{NO_TICKER}</span>;
}
