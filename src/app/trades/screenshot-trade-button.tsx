"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Image from "next/image";
import exampleTradeScreenshot from "../../../public/example-trade-screenshot.png";
import { ALLOWED_IMAGE_TYPES } from "@/lib/images/queries";
import type { ParseResult } from "@/lib/ocr/types";
import { BodyPortal } from "@/components/ui/BodyPortal";
import { MENU_ITEM } from "@/components/ui/Menu";
import { FormError } from "@/components/form-error";
import { useDialog } from "@/lib/a11y/use-dialog";
import { MAX_BATCH } from "@/lib/trades/backfill";
import {
  buildCore,
  detectedValues,
  fieldDef,
  missingRequired,
  MORE,
  PRIMARY,
  type FieldDef,
  type FormValues,
} from "@/lib/trades/screenshot-form";
import type { Trade } from "@/lib/trades/types";
import { entryPriceLabels } from "@/lib/trades/order-labels";
import { AiReadPanel } from "./ai-read-panel";
import { ScreenshotBatch } from "./screenshot-batch";
import { ScreenshotField } from "./screenshot-field";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_LARGE } from "@/lib/http/upload-limits";
import { newIdempotencyKey } from "@/lib/http/idempotency-key";
import { failureMessage } from "@/lib/api/failure-message";
import { IMPORT_PATH, IMPORT_SCREENSHOTS_HASH } from "@/lib/tour/signals";

type Step = "pick" | "scanning" | "review" | "batch";

/** The entries that hold something, so a sample's defaults only fill blanks. */
function dropBlank(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ""));
}

/** `label` for the empty-journal banner (4D); the header keeps the default. */
export function ScreenshotTradeButton({
  accountBalance = null,
  label = "From screenshot",
  asMenuItem = false,
}: {
  accountBalance?: number | null;
  label?: string;
  asMenuItem?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        // In a menu, the menu's button is the tour's target instead.
        data-tour-id={asMenuItem ? undefined : "trades-screenshot"}
        className={
          asMenuItem
            ? MENU_ITEM
            : "rounded-lg border border-zinc-300 dark:border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:border-zinc-500"
        }
      >
        {label}
      </button>
      <ScreenshotTradeDialog open={open} onClose={() => setOpen(false)} accountBalance={accountBalance} />
    </>
  );
}

/** Opens the screenshot import when Trades is reached with
 *  #import-screenshots: "Clear sample and log my own trades". */
export function OpenScreenshotImport({ accountBalance = null }: { accountBalance?: number | null }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (window.location.hash !== IMPORT_SCREENSHOTS_HASH) return;
    const timer = window.setTimeout(() => {
      history.replaceState(null, "", window.location.pathname + window.location.search);
      setOpen(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  return <ScreenshotTradeDialog open={open} onClose={() => setOpen(false)} accountBalance={accountBalance} />;
}

/**
 * A new account's first screen: the same dialog, asking for the last 10
 * closed trades at once (Dec 2026; it asked for one trade before), with a
 * sample screenshot to try and a way out to typing one or skipping. Every
 * path ends with the caller told what happened.
 */
export interface FirstRunHandlers {
  onCreated: (path: "screenshot" | "sample") => void;
  onTypeInstead: () => void;
  onSkip: () => void;
  onSample: () => void;
  onFile: () => void;
}

export function ScreenshotTradeDialog({
  open,
  onClose,
  accountBalance = null,
  firstRun,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  accountBalance?: number | null;
  firstRun?: FirstRunHandlers;
  /** Called once the trades are saved, in place of opening them: the caller
   *  has something of its own to finish on the page it is on. */
  onSaved?: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("pick");
  // Reading the bundled example rather than the user's own screenshot.
  const [sample, setSample] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [values, setValues] = useState<FormValues>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const createBusy = useRef(false);
  // Several screenshots at once: the list takes over from here.
  const [batch, setBatch] = useState<File[]>([]);
  const [batchSaving, setBatchSaving] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showExample, setShowExample] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function reset() {
    setStep("pick");
    setFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setResult(null);
    setValues({});
    setError(null);
    setShowRaw(false);
    setShowMore(false);
    setShowExample(false);
    setCopied(false);
    setSample(false);
    setBatch([]);
    setBatchSaving(false);
  }

  function close() {
    if (submitting || step === "scanning") return;
    // A list of read screenshots is work: a stray tap or Escape doesn't throw
    // it away. "Start over" does.
    if (step === "batch") return;
    // First run: leaving the review goes back to the first screen. Leaving
    // the first screen itself takes the "Skip for now" button -- a stray tap
    // on the backdrop or Escape must not end onboarding for good.
    if (firstRun) {
      if (step === "review") reset();
      return;
    }
    reset();
    onClose();
  }

  // "Try a sample trade": the example screenshot, read by the same reader a
  // real one goes through, so the first thing a new user sees is the feature
  // working, not a description of it.
  async function trySample() {
    if (loadingSample) return;
    setLoadingSample(true);
    setError(null);
    try {
      const blob = await (await fetch(exampleTradeScreenshot.src)).blob();
      setSample(true);
      await handleFile(new File([blob], "sample-trade.png", { type: blob.type || "image/png" }), true);
    } catch {
      setError("Couldn't load the sample. Try your own screenshot, or type the trade in.");
    } finally {
      setLoadingSample(false);
    }
  }

  // Escape, focus trap, scroll lock and focus restore. This dialog had none of
  // them: it could only be dismissed by clicking the backdrop, which is not
  // something a keyboard user can do, and it scrolls internally
  // (max-h-[90vh] overflow-y-auto) so tabbing out of it was especially easy.
  const fieldId = useId();
  const dialogRef = useDialog({
    open,
    onClose: close,
    // Matches the guard `close()` already applies -- a scan or a submit in
    // flight shouldn't be abandonable with a keystroke.
    closeOnEscape: !submitting && !batchSaving && step !== "scanning" && step !== "batch",
  });

  function set(key: string, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  const applyDetected = (parsed: ParseResult) => setValues(detectedValues(parsed));

  function problemWith(selected: File): string | null {
    if (!ALLOWED_IMAGE_TYPES.has(selected.type)) return "Unsupported image type. Use JPEG, PNG, WebP, or GIF.";
    if (selected.size > MAX_UPLOAD_BYTES) return UPLOAD_TOO_LARGE;
    return null;
  }

  /** What was dropped, picked or pasted. First run always gets the list, which
   *  asks for the setup and the rules; elsewhere one picture gets the form. */
  function handleFiles(selected: File[]) {
    if (selected.length === 0) return;
    if (!firstRun && selected.length === 1) {
      void handleFile(selected[0]);
      return;
    }
    setError(null);
    const usable = selected.filter((f) => problemWith(f) === null);
    if (usable.length === 0) {
      setError(problemWith(selected[0]));
      return;
    }
    const left = selected.length - usable.length;
    setError(
      [
        left > 0 && `${left} of the files ${left === 1 ? "isn't" : "aren't"} an image we can read (JPEG, PNG, WebP or GIF, up to 4 MB) and ${left === 1 ? "was" : "were"} left out.`,
        usable.length > MAX_BATCH && `That's more than ${MAX_BATCH}. The first ${MAX_BATCH} are here; add the rest after these are saved.`,
      ]
        .filter(Boolean)
        .join(" ") || null,
    );
    setBatch(usable.slice(0, MAX_BATCH));
    setStep("batch");
  }

  async function handleFile(selected: File, isSample = false) {
    setError(null);
    const problem = problemWith(selected);
    if (problem) {
      setError(problem);
      return;
    }

    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setStep("scanning");

    try {
      const formData = new FormData();
      formData.append("file", selected);
      const res = await fetch("/api/ocr/parse", { method: "POST", body: formData });
      const body = (await res.json()) as ParseResult;
      // The route always responds 200 with a full ParseResult shape, even on
      // an internal OCR failure -- but a platform-level failure (e.g. the
      // function itself erroring out) can return a non-2xx with a different
      // body shape entirely. Treat that the same as a network failure rather
      // than feeding a malformed object into applyDetected below.
      if (!res.ok || !body.core) throw new Error("OCR request failed");
      // Lists added later (warnings, 2026-10) are absent from older answers;
      // the review screen reads their length.
      const parsed: ParseResult = { ...body, extra: body.extra ?? [], warnings: body.warnings ?? [] };
      setResult(parsed);
      applyDetected(parsed);
      // The sample is a known picture: an AAPL limit buy (public/example-trade-
      // screenshot.png). Whatever the reader leaves blank of the three fields
      // a trade can't be saved without is filled from that, so trying the
      // sample is one more click, not a form to work out.
      if (isSample) {
        setValues((prev) => ({ ticker: "AAPL", direction: "long", status: "open", ...dropBlank(prev) }));
      }
      const detectedCount = Object.keys(parsed.core ?? {}).length;
      if (detectedCount === 0 && (parsed.extra?.length ?? 0) === 0) {
        setError("Couldn't read any trade details from the image. Fill them in below.");
      }
    } catch {
      setError("Couldn't read the image. Fill in the details below.");
      setValues({});
    }
    setStep("review");
  }

  // Allow pasting a screenshot straight from the clipboard while picking
  useEffect(() => {
    if (!open || step !== "pick") return;
    function onPaste(e: ClipboardEvent) {
      const pasted = Array.from(e.clipboardData?.items ?? [])
        .filter((i) => i.type.startsWith("image/"))
        .map((i) => i.getAsFile())
        .filter((f): f is File => f !== null);
      handleFiles(pasted);
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step]);

  async function handleCreate() {
    // A ref, not `submitting`: a double click fires both handlers before
    // the button re-renders as disabled.
    if (createBusy.current) return;
    createBusy.current = true;
    setSubmitting(true);
    setError(null);
    try {
      // Required fields are checked before this can run (the button is
      // disabled until they are filled), so nothing falls back to a default.
      const core = buildCore(values, accountBalance, result?.core.order_type?.raw);

      // One request with the details: a create followed by a separate PATCH
      // left a blank trade behind whenever the PATCH failed. The server now
      // saves both or neither.
      const res = await fetch("/api/trades", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": newIdempotencyKey() },
        body: JSON.stringify({ core }),
      });
      if (!res.ok) {
        setError(await failureMessage(res, "Failed to create the trade. Try again."));
        setSubmitting(false);
        createBusy.current = false;
        return;
      }
      const trade = (await res.json()) as { id: string };

      if (file) {
        const formData = new FormData();
        formData.append("file", file);
        await fetch(`/api/trades/${trade.id}/images`, { method: "POST", body: formData }).catch(() => {});
      }

      firstRun?.onCreated(sample ? "sample" : "screenshot");
      if (onSaved) {
        reset();
        createBusy.current = false;
        setSubmitting(false);
        onClose();
        onSaved();
        return;
      }
      router.push(`/trades/${trade.id}`);
    } catch {
      setError("Failed to create the trade. Check your connection and try again.");
      createBusy.current = false;
      setSubmitting(false);
    }
  }

  const missing = missingRequired(values);

  const renderField = (field: FieldDef) => (
    <ScreenshotField key={field.key} field={field} id={`${fieldId}-${field.key}`} values={values} result={result} onChange={set} />
  );

  // The order's own prices, named for its type with the trade page's names
  // ("Stop Price (trigger)", "Limit Price"). A stop-limit has two, so its
  // Limit Price sits beside the entry instead of folded away -- also when the
  // type is changed by hand (Alon's VEEV ticket, 2026-10-11).
  const priceNames = entryPriceLabels((values.order_type || null) as Trade["order_type"], !values.status || values.status === "pending");
  const showLimit = values.order_type === "stop_limit";
  const mainFields: FieldDef[] = PRIMARY.flatMap((f) =>
    f.key === "entry_price"
      ? [{ ...f, label: priceNames.entry }, ...(showLimit ? [{ key: "limit_price", label: "Limit Price", type: "number" } as FieldDef] : [])]
      : [f],
  );
  const moreDetected = MORE.filter((f) => !(showLimit && f.key === "limit_price") && (result?.core?.[f.key] || values[f.key]));

  return (
    <>
      <BodyPortal>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, pointerEvents: "auto" }}
            // Click-through while it fades out, so it can't swallow the next click.
            exit={{ opacity: 0, pointerEvents: "none" }}
            className={`dialog-backdrop fixed inset-0 flex items-center justify-center p-4 ${
              firstRun ? "z-[200] bg-black/70 backdrop-blur-sm" : "z-50 bg-black/40"
            }`}
            onClick={close}
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.15 }}
              className={`dialog-panel max-h-[92vh] w-full ${step === "batch" ? "max-w-3xl" : "max-w-md"} overflow-y-auto rounded-xl border border-zinc-200 dark:border-subtle bg-white dark:bg-card p-6`}
              onClick={(e) => e.stopPropagation()}
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${fieldId}-title`}
              tabIndex={-1}
            >
              <h2
                id={`${fieldId}-title`}
                className="mb-1 text-lg font-semibold text-zinc-900 dark:text-zinc-50"
              >
                {sample
                  ? "Your sample trade"
                  : step === "batch"
                    ? "Check your trades"
                    : firstRun
                      ? "Drop screenshots of your last 10 closed trades"
                      : "Trade from Screenshot"}
              </h2>
              {firstRun && sample ? (
                <p className="mb-4 text-sm text-zinc-500">
                  Read from an example order ticket, the way yours will be. Check it, then create it. It&apos;s a normal
                  trade you can delete any time.
                </p>
              ) : step === "batch" ? null : firstRun ? (
                // How to do it, in three plain steps, right after "How did you
                // hear about us?" (Alon, 2026-11-19): a new user should know
                // what to do before being asked to do it.
                <ol className="mb-4 flex flex-col gap-2.5 text-sm text-zinc-600 dark:text-zinc-300">
                  {[
                    ["Take a screenshot of each trade", "in your broker's app, one trade per picture. Have fewer than 10? Use what you have."],
                    ["Drop them all in the box below.", "The app reads the ticker, prices and size for you."],
                    ["Check the list and save.", "At 10 closed trades you get your first pattern report, free."],
                  ].map(([lead, rest], i) => (
                    <li key={lead} className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-900 dark:bg-white/10 dark:text-zinc-50"
                      >
                        {i + 1}
                      </span>
                      <span>
                        <span className="font-medium text-zinc-900 dark:text-zinc-100">{lead}</span> {rest}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mb-4 text-xs text-zinc-500">
                  Upload a screenshot of your fill, order, or position. It&apos;s read by the app&apos;s built-in
                  reader. It goes to an AI service only if you choose &ldquo;Read with AI&rdquo; (paid plan, your own
                  key).
                </p>
              )}

              {step === "pick" && (
                <>
                  <div
                    onDrop={(e) => {
                      e.preventDefault();
                      handleFiles(Array.from(e.dataTransfer.files));
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 px-4 py-10 text-sm text-zinc-500 transition-colors hover:border-primary hover:text-primary"
                  >
                    {firstRun ? "Click, paste, or drag your screenshots here" : "Click, paste, or drag screenshots here"}
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const selected = Array.from(e.target.files ?? []);
                      // So picking the same files again still counts as a change.
                      e.target.value = "";
                      handleFiles(selected);
                    }}
                  />

                  {!firstRun && (
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        router.push(IMPORT_PATH);
                      }}
                      className="mt-3 text-sm font-medium text-primary hover:underline"
                    >
                      Paste rows or upload a CSV instead
                    </button>
                  )}
                  {firstRun && (
                    <div className="mt-3 flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={trySample}
                        disabled={loadingSample}
                        className="w-full rounded-lg border border-zinc-300 px-5 py-2.5 text-sm font-medium text-zinc-700 hover:border-zinc-500 disabled:opacity-60 dark:border-zinc-700 dark:text-zinc-200"
                      >
                        {loadingSample ? "Loading the sample…" : "No screenshot handy? Try a sample trade"}
                      </button>
                      <p className="text-center text-xs text-zinc-500">
                        Or type a trade in yourself: a ticker, long or short, and a price is all it needs.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          reset();
                          firstRun.onFile();
                        }}
                        className="w-full rounded-lg border border-zinc-300 px-5 py-2.5 text-sm font-medium text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-200"
                      >
                        Paste rows or upload a CSV instead
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          reset();
                          firstRun.onSample();
                        }}
                        className="text-sm font-medium text-primary hover:underline"
                      >
                        See a sample report first
                      </button>
                      <div className="flex items-center justify-between pt-1 text-sm">
                        <button
                          type="button"
                          onClick={() => {
                            reset();
                            firstRun.onTypeInstead();
                          }}
                          className="text-zinc-600 hover:text-primary dark:text-zinc-300"
                        >
                          Type it in instead
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            reset();
                            firstRun.onSkip();
                          }}
                          className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                        >
                          Skip for now
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="mt-3 rounded-lg border border-zinc-200 dark:border-zinc-800">
                    <button
                      type="button"
                      onClick={() => setShowExample((v) => !v)}
                      className="flex w-full items-center justify-between px-3 py-2 text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                    >
                      <span>{showExample ? "Hide" : "Not sure what to screenshot?"} {showExample ? "" : "See an example"}</span>
                      <span className="text-[10px] text-zinc-400">{showExample ? "▲" : "▼"}</span>
                    </button>
                    {showExample && (
                      <div className="border-t border-zinc-200 dark:border-zinc-800 p-3">
                        <Image
                          src={exampleTradeScreenshot}
                          alt="Example trade screenshot with Entry Price, Stop Loss, Take Profit, and Shares highlighted"
                          className="w-full h-auto rounded-xl"
                        />
                        <p className="mt-2 text-[11px] text-zinc-500">
                          Crop or capture a view that clearly shows the ticker, direction (long/short), and as many of
                          the highlighted fields as your broker shows. Labeled or not, any layout, dark or light mode.
                        </p>
                      </div>
                    )}
                  </div>
                </>
              )}

              {step === "batch" && (
                <ScreenshotBatch
                  files={batch}
                  accountBalance={accountBalance}
                  onBusyChange={setBatchSaving}
                  onBack={reset}
                  onDone={() => {
                    firstRun?.onCreated("screenshot");
                    reset();
                    onClose();
                    if (onSaved) return onSaved();
                    router.push("/trades");
                    router.refresh();
                  }}
                />
              )}

              {step === "scanning" && (
                <div className="flex flex-col items-center gap-3 py-6">
                  {previewUrl && (
                    <div className="relative h-48 w-full">
                      <Image src={previewUrl} alt="Screenshot preview" fill unoptimized className="rounded-xl object-contain" />
                    </div>
                  )}
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-zinc-300 border-t-primary" />
                  <p className="text-xs text-zinc-500">Reading trade details from image...</p>
                </div>
              )}

              {step === "review" && (
                <div className="flex flex-col gap-3">
                  {previewUrl && (
                    <div className="relative h-32 w-full">
                      <Image src={previewUrl} alt="Screenshot preview" fill unoptimized className="rounded-xl object-contain" />
                    </div>
                  )}

                  {result && (result.broker || result.screenshotType !== "unknown") && (
                    <p className="text-[11px] text-zinc-500">
                      {result.broker ? `${result.broker} · ` : ""}
                      {result.screenshotType.replace(/_/g, " ")}
                    </p>
                  )}

                  <AiReadPanel
                    file={file}
                    onResult={(r) => {
                      setResult(r);
                      applyDetected(r);
                      setError(null);
                    }}
                  />

                  {/* Not for the sample: the example image prints a risk/reward
                      (8.42) its own prices don't give (2.14), and a new user's
                      first look at the reader shouldn't be a warning about our
                      picture. A real screenshot's warnings always show. */}
                  {result && !sample && result.warnings.length > 0 && (
                    <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2">
                      <p className="mb-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">Check before saving</p>
                      <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-zinc-600 dark:text-zinc-300">
                        {result.warnings.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {result?.duplicates && result.duplicates.length > 0 && (
                    <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-[11px] text-zinc-600 dark:text-zinc-300">
                      <p className="mb-1 font-semibold text-amber-700 dark:text-amber-400">
                        This looks like a trade you already have
                      </p>
                      {result.duplicates.map((d) => (
                        <a key={d.id} href={`/trades/${d.id}`} target="_blank" rel="noreferrer" className="mr-3 text-primary hover:underline">
                          {d.status} trade{d.entryDate ? ` from ${d.entryDate.slice(0, 10)}` : ""}
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{mainFields.map(renderField)}</div>

                  {moreDetected.length > 0 && (
                    <div className="rounded-lg border border-zinc-200 dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => setShowMore((v) => !v)}
                        className="flex w-full items-center justify-between px-3 py-2 text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                      >
                        <span>
                          {showMore ? "Hide" : "Show"} {moreDetected.length} more detected field
                          {moreDetected.length > 1 ? "s" : ""}
                        </span>
                        <span className="text-[10px] text-zinc-400">{showMore ? "▲" : "▼"}</span>
                      </button>
                      {showMore && <div className="grid grid-cols-1 gap-3 border-t border-zinc-200 dark:border-zinc-800 p-3 sm:grid-cols-2">{moreDetected.map(renderField)}</div>}
                    </div>
                  )}

                  {result && result.extra.length > 0 && (
                    <div className="rounded-lg bg-zinc-100 dark:bg-zinc-950 px-3 py-2">
                      <p className="mb-1 text-xs text-zinc-500">Also read (no field to save)</p>
                      <div className="flex flex-wrap gap-x-3 gap-y-1">
                        {result.extra.map((e) => (
                          <span key={e.key} className="text-[11px] text-zinc-400">
                            {e.label}: <span className="text-zinc-600 dark:text-zinc-300">{String(e.value)}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <p className="text-xs text-zinc-500">
                    Values read next to their own label are filled in. Anything uncertain is shown as a suggestion you
                    can accept, and anything not read is left blank for you. Nothing is guessed. The screenshot is
                    attached automatically.
                  </p>

                  {result?.log.rawText && (
                    <div className="rounded-lg border border-zinc-200 dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => setShowRaw((v) => !v)}
                        className="flex w-full items-center justify-between px-3 py-2 text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                      >
                        <span>{showRaw ? "Hide" : "Show"} what the scan read</span>
                        <span className="text-[10px] text-zinc-400">{showRaw ? "▲" : "▼"}</span>
                      </button>
                      {showRaw && (
                        <div className="border-t border-zinc-200 dark:border-zinc-800 p-3">
                          <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-zinc-100 dark:bg-zinc-950 p-2 text-[11px] leading-snug text-zinc-600 dark:text-zinc-400">
                            {result.log.rawText}
                          </pre>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(result.log.rawText).then(
                                () => {
                                  setCopied(true);
                                  setTimeout(() => setCopied(false), 1500);
                                },
                                () => {},
                              );
                            }}
                            className="mt-2 rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1 text-xs text-zinc-600 dark:text-zinc-300 hover:border-zinc-500"
                          >
                            {copied ? "Copied!" : "Copy text"}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {missing.length > 0 && (
                    <p className="text-right text-[11px] text-amber-700 dark:text-amber-400">
                      Fill in {missing.map((k) => fieldDef(k).label).join(", ")} to
                      create the trade.
                    </p>
                  )}
                  {/* Pinned to the bottom of the dialog, so on a phone Create
                      trade is in reach without scrolling past every field. */}
                  <div className="sticky -bottom-6 -mx-6 mt-2 flex items-center justify-between border-t border-zinc-200 bg-white px-6 pb-6 pt-3 dark:border-subtle dark:bg-card">
                    <button onClick={reset} disabled={submitting} className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-50">
                      Try another image
                    </button>
                    <button
                      onClick={handleCreate}
                      disabled={submitting || missing.length > 0}
                      className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white dark:text-zinc-950 hover:brightness-110 disabled:opacity-50"
                    >
                      {submitting ? "Creating..." : "Create trade"}
                    </button>
                  </div>
                </div>
              )}

              <FormError size="xs" className="mt-3">{error}</FormError>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      </BodyPortal>
    </>
  );
}
