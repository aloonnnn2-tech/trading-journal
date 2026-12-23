"use client";

import { motion, type HTMLMotionProps } from "framer-motion";
import { usePreferences } from "@/components/preferences/preferences-provider";

type CardProps = HTMLMotionProps<"div"> & { hoverable?: boolean };

// A plain surface. It renders complete: no entrance, no reveal on scroll.
// The small hover lift is the reader's own setting (Setup -> Settings).
export function Card({ className = "", hoverable = true, ...props }: CardProps) {
  // Setup -> Settings "Hover motion". Outside the app (no provider) this
  // reads the default, on.
  const { prefs } = usePreferences();
  const lift = hoverable && prefs.hoverMotion;

  return (
    <motion.div
      whileHover={lift ? { y: -1, transition: { duration: 0.15 } } : undefined}
      // Inert in V1; Design V2 uses it to cancel the entrance animation and
      // the hover lift. See design-v2.css section 5.
      data-v2-flat
      className={`rounded-xl border border-zinc-200 dark:border-subtle bg-white dark:bg-card p-4 sm:p-5 transition-colors ${className}`}
      {...props}
    />
  );
}
