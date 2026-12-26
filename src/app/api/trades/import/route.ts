import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getUserIdFromHeader } from "@/lib/supabase/auth";
import { withIdempotency } from "@/lib/http/idempotency";
import { listFieldDefinitions } from "@/lib/fields/definitions";
import {
  buildRowFromMapping,
  deriveStatusAndResult,
  withDerivedFields,
  type ImportTarget,
  importedFeeSign,
} from "@/lib/trades/import";
import { logEvent, SERVER_SESSION_ID } from "@/lib/tracking/log";
import { listCommissionRules } from "@/lib/commissions/queries";
import { resolveCommission } from "@/lib/commissions/calculate";
import { enforceRateLimit } from "@/lib/rate-limit";
import { enforceDailyCap } from "@/lib/rate-limits/daily";
import { log } from "@/lib/observability/log";
import { ROW_LIMIT_IMPORT_MESSAGE } from "@/lib/limits";
import { isInJournal, loadJournalIndex } from "@/lib/trades/import-duplicates";
import { failedMessage, insertTrades, NOTHING_SAVED_MESSAGE, REFUSED_MESSAGE } from "@/lib/trades/import-insert";
import { linkSetups } from "@/lib/trades/import-setups";

// Bounds the JSON body: the rows array arrives straight from the client with
// no limit of its own, so without this one request can hold an unbounded
// array in memory and fan out into hundreds of batched inserts. Matches the
// xlsx parser's ceiling so the two halves of an import agree.
const MAX_ROWS = 20_000;

// Spreadsheet cells arrive as strings from both producers (papaparse for CSV,
// and the xlsx route, which stringifies every cell). Numbers and booleans are
// coerced rather than rejected so a hand-rolled client still works, while
// objects, arrays and nulls -- the shapes that made raw.trim() throw -- are
// refused with a 400 that names the offending path.
const cellValue = z
  .union([z.string(), z.number(), z.boolean(), z.null()])
  .transform((v) => (v == null ? "" : String(v)));

const importBodySchema = z.object({
  rows: z.array(z.record(z.string(), cellValue)).max(MAX_ROWS),
  // Values are column targets ("ignore", a core field name, or "custom:<id>").
  // buildRowFromMapping calls .startsWith on them, so they must be strings;
  // an unrecognised one is already reported per-row as a column error.
  mapping: z.record(z.string(), z.string()).optional(),
});

// A repeated submit (same Idempotency-Key -- a double click, a retried
// request) gets the first import's answer back instead of importing the
// whole file a second time. See src/lib/http/idempotency.ts.
export async function POST(request: Request) {
  const userId = await getUserIdFromHeader();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return withIdempotency(request, userId, "trades.import", () => runImport(request));
}

async function runImport(request: Request): Promise<Response> {
  const userId = await getUserIdFromHeader();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // One import can insert up to 20,000 rows across dozens of batched writes,
  // so this is among the heaviest database operations in the app. Importing a
  // broker export is something a person does a handful of times, not ten
  // times a minute.
  const limited = await enforceRateLimit(
    `import:${userId}`,
    10,
    60_000,
    "Too many imports in a row. Wait a minute, then try again -- rows already imported were saved.",
  );
  if (limited) return limited;
  const daily = await enforceDailyCap("import", userId);
  if (daily) return daily;

  const supabase = await createClient();

  // A malformed body is a client mistake, not a server fault -- parsing it
  // unguarded turned every bad request into an unhandled throw and a 500.
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // The shape checks used to stop at "rows is a non-empty array" and "mapping
  // is an object", which left everything inside them unchecked -- and
  // buildRowFromMapping indexes both. Measured against the real function, a
  // null row, a non-string cell value, and a non-string mapping target each
  // threw a TypeError, which surfaces here as a 500 that abandons the whole
  // import, valid rows included.
  const parsed = importBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: `Invalid import body${issue ? `: ${issue.path.join(".")} ${issue.message}` : ""}` },
      { status: 400 },
    );
  }

  const rows = parsed.data.rows;
  const mapping = (parsed.data.mapping ?? {}) as Record<string, ImportTarget>;

  if (rows.length === 0) {
    return NextResponse.json({ error: "No rows to import" }, { status: 400 });
  }
  if (rows.length > MAX_ROWS) {
    return NextResponse.json(
      { error: `Too many rows — import at most ${MAX_ROWS.toLocaleString()} at a time.` },
      { status: 413 },
    );
  }

  // Both entity types: the wizard now lets a "Mode" column route a row to
  // investment mode, so a mapped custom-field id might belong to either
  // trade or investment field definitions -- see import-wizard.tsx.
  const [tradeFieldDefinitions, investmentFieldDefinitions] = await Promise.all([
    listFieldDefinitions(supabase, "trade"),
    listFieldDefinitions(supabase, "investment"),
  ]);
  const fieldDefinitionsById = new Map(
    [...tradeFieldDefinitions, ...investmentFieldDefinitions].map((f) => [f.id, f]),
  );

  // The journal as it is now: rows already in it are left out below. The page
  // marks them too, but it was loaded before another tab may have saved.
  const [commissionRules, journal] = await Promise.all([listCommissionRules(supabase), loadJournalIndex(supabase)]);

  const toInsert: (Record<string, unknown> & { id: string })[] = [];
  /** The file's row number for each of toInsert. */
  const rowOf: number[] = [];
  const setups = new Map<string, string>();
  let skipped = 0;
  const rowErrors: { row: number; message: string }[] = [];

  const built = rows.map((row) => buildRowFromMapping(row, mapping, fieldDefinitionsById));
  const feeSign = importedFeeSign(built.map((b) => b.core.commission));

  rows.forEach((_row, index) => {
    const result = built[index];
    if (isInJournal(result.core, journal)) {
      skipped += 1;
      return;
    }
    if (result.error) {
      if (!result.core.ticker) {
        // No ticker to anchor the row to -- skipped entirely, not inserted.
        rowErrors.push({ row: index + 1, message: `skipped: ${result.error}` });
        return;
      }
      // Still has a ticker, so it's inserted below with whatever parsed
      // cleanly (see buildRowFromMapping's doc comment) -- say so
      // explicitly, otherwise this reads as "row failed" and a user who
      // fixes the source file and re-imports ends up double-importing it.
      rowErrors.push({ row: index + 1, message: `imported with issues: ${result.error}` });
    }

    // Three passes, because these depend on each other in a cycle:
    // status is inferred partly from whether a P/L exists, the commission
    // owed depends on status (an open position hasn't paid an exit fee),
    // and the final P/L is net of that commission. So: derive a
    // provisional P/L to settle status, price the commission against it,
    // then recompute P/L (and re-derive `result`, which reads the sign of
    // the *net* number -- a thin win that fees turn into a loss should
    // import as a loss).
    const provisional = withDerivedFields(result.core);
    const provisionalStatus = deriveStatusAndResult(result.core, provisional);
    // A commission column mapped in the source file always wins over the
    // rules -- it's the broker's own number for this specific fill.
    const mapped = result.core.commission;
    const isMapped = mapped != null && Number.isFinite(Number(mapped));
    // In the journal's own sign: see importedFeeSign.
    const commission = isMapped
      ? Number(mapped) * feeSign
      : resolveCommission(commissionRules, {
          mode: (result.core.mode as string) ?? "trade",
          asset_type: (result.core.asset_type as string) ?? null,
          market: (result.core.market as string) ?? null,
          status: provisionalStatus.status,
          direction: (result.core.direction as string) ?? null,
          entry_price: (result.core.entry_price as number) ?? null,
          exit_price: (result.core.exit_price as number) ?? null,
          shares: (result.core.shares as number) ?? null,
          ticker: (result.core.ticker as string) ?? null,
          lots: (result.core.lots as number) ?? null,
          order_type: (result.core.order_type as string) ?? null,
        });

    const withDerived = withDerivedFields(result.core, commission);
    // Made here, so each row's setup can be linked to it after the insert.
    const id = randomUUID();
    if (result.setup) setups.set(id, result.setup);
    rowOf.push(index + 1);
    toInsert.push({
      id,
      user_id: userId,
      mode: "trade",
      ...withDerived,
      commission,
      commission_manual: isMapped,
      ...deriveStatusAndResult(result.core, withDerived),
      custom_fields: result.custom_fields,
    });
  });

  const { saved, refused, failed, limitReached } = await insertTrades(supabase, toInsert);
  const imported = saved.length;
  // Nothing went in and trying again may work: a failure, so the page keeps
  // the rows and the request key is freed for the retry.
  if (imported === 0 && failed > 0) return NextResponse.json({ error: NOTHING_SAVED_MESSAGE }, { status: 503 });
  for (const i of refused) rowErrors.push({ row: rowOf[i], message: REFUSED_MESSAGE });
  if (failed > 0) rowErrors.push({ row: -1, message: failedMessage(failed) });
  if (limitReached) rowErrors.push({ row: -1, message: ROW_LIMIT_IMPORT_MESSAGE });

  const savedSetups = new Map<string, string>();
  for (const i of saved) {
    const setup = setups.get(toInsert[i].id);
    if (setup) savedSetups.set(toInsert[i].id, setup);
  }

  if (savedSetups.size > 0) {
    try {
      await linkSetups(supabase, userId, savedSetups);
    } catch (error) {
      log.error("import.setups_failed", { error });
      rowErrors.push({ row: -1, message: "The trades are saved, but some of their setups aren't. Add those on the Trades page." });
    }
  }

  void logEvent(userId, SERVER_SESSION_ID, "import_used", {
    imported,
    errors: rowErrors.length,
  });
  return NextResponse.json({ imported, skipped, errors: rowErrors });
}
