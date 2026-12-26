"use client";

import { useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import {
  animate,
  motion,
  useAnimationFrame,
  useInView,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
  type AnimationPlaybackControls,
  type MotionValue,
  type TargetAndTransition,
} from "framer-motion";
import { Pause, Play } from "lucide-react";
import { FIELD_LABELS } from "@/lib/ocr/types";
import { SectionHeadline } from "@/components/landing/v2/SectionHeadline";
import { frontCard, turnsToReach } from "@/components/landing/v2/orbit";
import { REVIEW_BREAKDOWN, REVIEW_SCORE } from "@/components/landing/v2/tour-content";
import { Num } from "@/components/ui/Num";
import exampleScreenshot from "../../../../public/example-trade-screenshot.png";

// Three cards turning round a vertical axis, beside the three steps they show.
// One trade goes through all of them: its screenshot, its trade card, its
// review. The steps are always readable; the cards only illustrate them.
//
// The stack was removed in the 2026-12 redesign and brought back, redrawn, at
// Alon's request (25 Dec 2026). By an earlier decision of his (26 Sep 2026) it
// turns whatever prefers-reduced-motion says, because on Windows that setting
// is often off without the visitor choosing it. Picking a step or pressing
// Pause stops it (WCAG 2.2.2), and it rests while off screen.

const STEP_MS = 4000;
const THIRD_TURN = (2 * Math.PI) / 3;
/** Radius of the orbit, as a percentage of the card's width. */
const RADIUS_PCT = 36;
const JUMP_S = 0.5;

// Progress through one hand-off, 0..1 -> 0..1: lingers at both ends, but never
// quite stops.
function warp(p: number): number {
  const s = (p * p * p) / (p * p * p + (1 - p) * (1 - p) * (1 - p));
  return 0.94 * s + 0.06 * p;
}

// The example order ticket the import dialog itself demonstrates with.
const DETECTED: { key: keyof typeof FIELD_LABELS; value: string; confidence: number }[] = [
  { key: "entry_price", value: "192.30", confidence: 94 },
  { key: "stop_loss", value: "188.00", confidence: 90 },
  { key: "take_profit", value: "201.50", confidence: 90 },
  { key: "shares", value: "10", confidence: 88 },
];

/** `play` is false in the server's HTML, so every card arrives complete and
 *  only replays its small sequence once it comes round to the front. */
interface FaceProps {
  play: boolean;
}

const from = <T extends TargetAndTransition>(play: boolean, state: T) => (play ? state : false);

function ScreenshotFace({ play }: FaceProps) {
  return (
    <div className="flex h-full items-center justify-center bg-zinc-100 p-5 dark:bg-zinc-950">
      <div className="relative h-full">
        <Image
          src={exampleScreenshot}
          alt="An example broker order ticket for AAPL"
          className="h-full w-auto rounded-md object-contain"
        />
        {play && (
          <motion.div
            aria-hidden
            className="absolute inset-x-0 h-0.5 bg-primary"
            initial={{ top: "0%", opacity: 1 }}
            animate={{ top: "100%", opacity: [1, 1, 0] }}
            transition={{ duration: 1.4, ease: "easeInOut" }}
          />
        )}
      </div>
    </div>
  );
}

function TradeFace({ play }: FaceProps) {
  return (
    <div className="flex h-full flex-col px-5 py-5 sm:px-6">
      <div className="flex items-baseline justify-between">
        <p className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">AAPL</p>
        <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">Long</p>
      </div>
      <dl className="mt-4 flex flex-1 flex-col">
        {DETECTED.map((f, i) => (
          <motion.div
            key={f.key}
            className="flex flex-1 items-center border-t border-zinc-200 text-sm dark:border-subtle"
            initial={from(play, { opacity: 0, y: 6 })}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.1 + i * 0.1 }}
          >
            <dt className="flex-1 text-zinc-500 dark:text-zinc-400">{FIELD_LABELS[f.key]}</dt>
            <dd className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
              <Num>{f.value}</Num>
            </dd>
            <dd className="w-20 text-right text-xs text-zinc-500 dark:text-zinc-400">
              <Num>{`${f.confidence}%`}</Num> sure
            </dd>
          </motion.div>
        ))}
      </dl>
    </div>
  );
}

function ReviewFace({ play }: FaceProps) {
  return (
    <div className="flex h-full flex-col px-5 py-5 sm:px-6">
      <p className="flex items-baseline gap-2 text-zinc-900 dark:text-zinc-50">
        <Num className="text-5xl font-semibold leading-none">{REVIEW_SCORE}</Num>
        <span className="text-sm text-zinc-500 dark:text-zinc-400">out of 100</span>
      </p>
      <dl className="mt-5 flex flex-1 flex-col justify-between text-sm">
        {REVIEW_BREAKDOWN.map(([label, value], i) => (
          <div key={label} className="flex items-center gap-3">
            <dt className="w-20 shrink-0 text-zinc-500 dark:text-zinc-400">{label}</dt>
            <dd aria-hidden className="h-1.5 flex-1 bg-zinc-200 dark:bg-zinc-800">
              <motion.div
                className="h-full origin-left bg-zinc-900 dark:bg-zinc-100"
                style={{ width: `${value}%` }}
                initial={from(play, { scaleX: 0 })}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.45, delay: 0.1 + i * 0.06, ease: "easeOut" }}
              />
            </dd>
            <dd className="w-6 shrink-0 text-right text-zinc-900 dark:text-zinc-100">
              <Num>{value}</Num>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

interface Step {
  headline: string;
  body: string;
  note?: string;
  /** The card's title bar. */
  title: string;
  face: (props: FaceProps) => ReactNode;
}

const STEPS: Step[] = [
  {
    headline: "Drop in a screenshot",
    body: "Take it from your broker or platform. The app's own reader parses it; nothing goes to an AI service unless you choose to.",
    title: "Your screenshot",
    face: ScreenshotFace,
  },
  {
    headline: "It becomes a trade card",
    body: "Symbol, direction, entry, exit and size are read off the image and filled in for you, each with a confidence mark to check before you save.",
    title: "Trade card",
    face: TradeFace,
  },
  {
    headline: "Get an AI review",
    body: "Every closed trade scored on how it was executed, not on whether it won. A winning trade can still score poorly.",
    note: "Part of the paid plan, coming soon.",
    title: "AI review",
    face: ReviewFace,
  },
];

// `turns` is the shared clock: how many hand-offs have happened. Card i sits
// (i - turns) thirds of the way round, so card 0 starts at the front.
function OrbitCard({ index, turns, step }: { index: number; turns: MotionValue<number>; step: Step }) {
  const angle = useTransform(turns, (t) => (index - t) * THIRD_TURN);
  /** 1 at the front, 0 at the very back. */
  const depth = useTransform(angle, (a) => (Math.cos(a) + 1) / 2);
  const x = useTransform(angle, (a) => `${(Math.sin(a) * RADIUS_PCT).toFixed(2)}%`);
  const rotateY = useTransform(angle, (a) => Number((Math.sin(a) * 24).toFixed(2)));
  const scale = useTransform(depth, (d) => Number((0.8 + 0.2 * d).toFixed(4)));
  const zIndex = useTransform(depth, (d) => Math.round(d * 100));
  // Cards behind fade toward the page. A veil, not opacity: a see-through card
  // shows the one behind it through its own text.
  const veil = useTransform(depth, (d) => Number((0.75 * (1 - d)).toFixed(3)));

  const [arrivals, setArrivals] = useState(0);
  const wasFront = useRef(index === 0);
  useMotionValueEvent(depth, "change", (d) => {
    const isFront = d > 0.9;
    if (isFront && !wasFront.current) setArrivals((n) => n + 1);
    wasFront.current = isFront;
  });

  const Face = step.face;
  return (
    <motion.div
      style={{ x, rotateY, scale, zIndex, transformPerspective: 1200 }}
      className="absolute inset-0 flex flex-col overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-[0_24px_48px_-28px_rgba(0,0,0,0.45)] dark:border-zinc-700 dark:bg-card"
    >
      <p className="flex shrink-0 items-center gap-2.5 border-b border-zinc-200 px-5 py-3 text-sm font-medium text-zinc-900 dark:border-subtle dark:text-zinc-100 sm:px-6">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
          {index + 1}
        </span>
        {step.title}
      </p>
      <div className="min-h-0 flex-1">
        <Face key={arrivals} play={arrivals > 0} />
      </div>
      <motion.div
        aria-hidden
        style={{ opacity: veil }}
        className="pointer-events-none absolute inset-0 bg-background"
      />
    </motion.div>
  );
}

export function HowItWorks() {
  const stage = useRef<HTMLDivElement>(null);
  const inView = useInView(stage);
  const turns = useMotionValue(0);
  /** How far through the front step's time we are; drives the blue line. */
  const progress = useMotionValue(0.5);
  const elapsed = useRef(0);
  const jump = useRef<AnimationPlaybackControls | null>(null);
  const [front, setFront] = useState(0);
  const [paused, setPaused] = useState(false);

  useAnimationFrame((_, delta) => {
    if (paused || !inView) return;
    // Capped, so coming back to a background tab doesn't skip ahead.
    elapsed.current += Math.min(delta, 50);
    const whole = Math.floor(elapsed.current / STEP_MS);
    const p = (elapsed.current % STEP_MS) / STEP_MS;
    turns.set(whole + warp(p));
    progress.set((p + 0.5) % 1);
    // Cards swap places halfway through a hand-off.
    setFront(frontCard(p < 0.5 ? whole : whole + 1, STEPS.length));
  });

  const settleOn = (target: number) => {
    const next = turnsToReach(Math.round(turns.get()), target, STEPS.length);
    elapsed.current = next * STEP_MS;
    setPaused(true);
    setFront(target);
    progress.set(1);
    jump.current?.stop();
    jump.current = animate(turns, next, { duration: JUMP_S, ease: [0.23, 1, 0.32, 1] });
  };

  const togglePause = () => {
    if (!paused) return settleOn(front);
    jump.current?.stop();
    turns.set(elapsed.current / STEP_MS);
    setPaused(false);
  };

  return (
    <section id="how-it-works" className="scroll-mt-20">
      <SectionHeadline>From screenshot to review</SectionHeadline>
      <div className="mx-auto grid w-full max-w-[77rem] items-center gap-10 px-6 sm:px-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div ref={stage} className="lg:order-2">
          <div className="relative mx-auto h-[21rem] w-[80%] max-w-[25rem] sm:h-[25rem]">
            {STEPS.map((step, i) => (
              <OrbitCard key={step.title} index={i} turns={turns} step={step} />
            ))}
          </div>
          <div className="mt-6 flex items-center justify-center gap-4 text-sm text-zinc-500 dark:text-zinc-400">
            <span>Sample data</span>
            <button
              type="button"
              onClick={togglePause}
              className="flex items-center gap-1.5 rounded-md px-2 py-1.5 font-medium text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
            >
              {paused ? <Play className="h-3.5 w-3.5" aria-hidden /> : <Pause className="h-3.5 w-3.5" aria-hidden />}
              {paused ? "Play" : "Pause"}
            </button>
          </div>
        </div>

        <ol className="flex flex-col">
          {STEPS.map((step, i) => {
            const active = i === front;
            return (
              <li key={step.headline} className="group relative border-t border-zinc-200 py-5 dark:border-subtle">
                {active && (
                  <motion.div
                    aria-hidden
                    style={{ scaleX: progress }}
                    className="absolute inset-x-0 -top-px h-0.5 origin-left bg-primary"
                  />
                )}
                <h3 className="text-lg font-semibold">
                  {/* The button's ::after covers the whole step. */}
                  <button
                    type="button"
                    onClick={() => settleOn(i)}
                    aria-current={active ? "step" : undefined}
                    className={`text-left transition-colors after:absolute after:inset-0 group-hover:text-zinc-900 dark:group-hover:text-zinc-50 ${
                      active ? "text-zinc-900 dark:text-zinc-50" : "text-zinc-500 dark:text-zinc-400"
                    }`}
                  >
                    {i + 1}. {step.headline}
                  </button>
                </h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400">{step.body}</p>
                {step.note && <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">{step.note}</p>}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
