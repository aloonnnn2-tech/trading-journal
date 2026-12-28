"use client";

import { Suspense, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { PUBLIC_PATHS } from "@/lib/public-paths";

// A dropped download costs the tour, never the page under it.
const TourOverlay = dynamic(() =>
  import("./tour-overlay").then((mod) => mod.TourOverlay).catch(() => () => null),
);

/**
 * The guided tour, loaded from the first app page on. It does nothing on the
 * public ones, so their visitors don't download it. Once loaded it stays: a
 * tour keeps its place while the user looks at a public page.
 */
export function TourLoader() {
  const isPublicPage = PUBLIC_PATHS.includes(usePathname());
  const [needed, setNeeded] = useState(!isPublicPage);
  if (!needed && !isPublicPage) setNeeded(true);
  if (!needed) return null;
  // next/dynamic adds no Suspense of its own here: without this one the whole
  // app would ignore clicks until the tour's code is in.
  return (
    <Suspense fallback={null}>
      <TourOverlay />
    </Suspense>
  );
}
