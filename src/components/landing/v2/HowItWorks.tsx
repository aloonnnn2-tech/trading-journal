import type { ReactNode } from "react";
import Image from "next/image";
import { FIELD_LABELS } from "@/lib/ocr/types";
import { SectionHeadline } from "@/components/landing/v2/SectionHeadline";
import { REVIEW_BREAKDOWN, REVIEW_SCORE } from "@/components/landing/v2/tour-content";
import { Num } from "@/components/ui/Num";
import exampleScreenshot from "../../../../public/example-trade-screenshot.png";

// Three steps, side by side, stacked on a phone. Screenshot in, trade card
// out, execution scored. Sample data throughout.

// Matches the example order ticket the OCR dialog itself demonstrates with.
const DETECTED: { key: keyof typeof FIELD_LABELS; value: string; confidence: number }[] = [
  { key: "ticker", value: "AAPL", confidence: 96 },
  { key: "direction", value: "Long", confidence: 91 },
  { key: "entry_price", value: "192.30", confidence: 94 },
  { key: "take_profit", value: "201.50", confidence: 90 },
  { key: "stop_loss", value: "188.00", confidence: 90 },
  { key: "shares", value: "10", confidence: 88 },
];

function UploadVisual() {
  return (
    <div className="flex h-full items-center justify-center p-4">
      <Image
        src={exampleScreenshot}
        alt="An example broker order ticket for AAPL"
        className="h-full w-auto rounded-md border border-zinc-200 object-contain dark:border-zinc-700"
      />
    </div>
  );
}

function DetectedVisual() {
  return (
    <dl className="flex h-full flex-col justify-center gap-1.5 px-5 text-sm">
      {DETECTED.map((f) => (
        <div key={f.key} className="flex items-baseline gap-2">
          <dt className="flex-1 text-zinc-500 dark:text-zinc-400">{FIELD_LABELS[f.key]}</dt>
          <dd className="font-medium text-zinc-900 dark:text-zinc-100">
            {/\d/.test(f.value) ? <Num>{f.value}</Num> : f.value}
          </dd>
          <dd className="w-20 text-right text-xs text-zinc-500 dark:text-zinc-400">
            <Num>{`${f.confidence}%`}</Num> sure
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ReviewVisual() {
  return (
    <div className="flex h-full items-center gap-5 px-5">
      <p className="shrink-0 text-zinc-900 dark:text-zinc-50">
        <Num className="text-4xl font-semibold">{REVIEW_SCORE}</Num>
        <span className="mt-1 block text-xs text-zinc-500 dark:text-zinc-400">out of 100</span>
      </p>
      <dl className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm">
        {REVIEW_BREAKDOWN.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-zinc-500 dark:text-zinc-400">{label}</dt>
            <dd className="text-zinc-900 dark:text-zinc-100">
              <Num>{value}</Num>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const STEPS: { headline: string; body: string; note?: string; visual: ReactNode }[] = [
  {
    headline: "Drop in a screenshot",
    body: "Take it from your broker or platform. The app's own reader parses it; nothing goes to an AI service unless you choose to.",
    visual: <UploadVisual />,
  },
  {
    headline: "It becomes a trade card",
    body: "Symbol, direction, entry, exit and size are read off the image and filled in for you, each with a confidence mark to check before you save.",
    visual: <DetectedVisual />,
  },
  {
    headline: "Get an AI review",
    body: "Every closed trade scored on how it was executed, not on whether it won. A winning trade can still score poorly.",
    note: "Part of the paid plan, coming soon.",
    visual: <ReviewVisual />,
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20">
      <SectionHeadline>From screenshot to review</SectionHeadline>
      <div className="mx-auto w-full max-w-[77rem] px-6 sm:px-10">
        <ol className="grid gap-10 md:grid-cols-3 md:gap-6">
          {STEPS.map((step, i) => (
            <li key={step.headline}>
              <div className="h-52 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-subtle dark:bg-card">
                {step.visual}
              </div>
              <h3 className="mt-5 text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                {i + 1}. {step.headline}
              </h3>
              <p className="mt-2 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400">{step.body}</p>
              {step.note && <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">{step.note}</p>}
            </li>
          ))}
        </ol>
        <p className="mt-8 text-sm text-zinc-500 dark:text-zinc-400">Sample data</p>
      </div>
    </section>
  );
}
