import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { BUILD_REQUIRED, missingEnv, missingEnvMessage } from "./src/lib/env/required";

// `next build` stops here, naming the variable, rather than shipping an app
// whose browser bundle has no Supabase address (src/lib/env/required.ts).
// Only the build: `next dev` and tests load this file too.
if (process.argv.includes("build")) {
  const missing = missingEnv(BUILD_REQUIRED, process.env);
  if (missing.length > 0) throw new Error(missingEnvMessage(missing, "next build"));
}

const nextConfig: NextConfig = {
  // Development only: Next's floating button sat on the side menu's Account
  // button. Errors still open their overlay.
  devIndicators: false,
  experimental: {
    // No persistent Turbopack cache for `next build`. Since 16.3 it is on by
    // default, and it stores a snapshot of the WHOLE build environment --
    // every variable, AI_KEY_ENCRYPTION_SECRET and CRON_SECRET included -- in
    // .next/cache/turbopack/*.sst, which Netlify saves and restores between
    // builds (see netlify.toml). Reading secrets indirectly doesn't help: it
    // is the process environment itself that is recorded, not the reads.
    // Cost: every build compiles from cold. `npm run check:cache-secrets`
    // confirms nothing lands there after a build.
    turbopackFileSystemCacheForBuild: false,
  },
  // exceljs depends on unzipper, which since 0.12 has a helper for reading
  // zips out of Amazon S3 and require()s the AWS client inside it. Nothing
  // here calls that helper and the client isn't installed, but the bundler
  // resolves every require() it sees, so the build fails without this.
  turbopack: {
    resolveAlias: { "@aws-sdk/client-s3": "./src/lib/empty-module.ts" },
  },
  // Security headers applied to every response, including the static assets
  // and cron routes the proxy matcher deliberately skips. The
  // Content-Security-Policy is NOT here: it carries a per-request nonce,
  // which a build-time config like this one cannot produce. See src/proxy.ts.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Two years, subdomains included, preload-eligible. The site is
          // already HTTPS-only; this closes the one request that isn't --
          // the first plain-HTTP hit of a typed or bookmarked address, which
          // is exactly where a session cookie can be stripped off in transit.
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          // Stops the browser second-guessing a Content-Type. Load-bearing
          // here because users upload their own images: a file served as
          // image/png must never be sniffed into text/html and executed as a
          // page on this origin.
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Restates the CSP's frame-ancestors for browsers that don't
          // implement it. Clickjacking is a genuine risk on an app whose
          // destructive actions (delete trade, delete account) sit one click
          // behind a confirm dialog.
          { key: "X-Frame-Options", value: "DENY" },
          // Full URL same-origin, bare origin cross-origin. Trade pages carry
          // ids in the path; those shouldn't ride along in the Referer of an
          // outbound link.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Nothing in this app uses any of these, so refuse them outright
          // rather than leaving the capability available to injected content.
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
          },
          // Severs the window.opener link from any page that opens this one,
          // so a cross-origin tab can't reach into this one's window.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
    ];
  },
  // Trade screenshots are served via short-lived Supabase Storage signed
  // URLs (see src/lib/images/queries.ts) -- next/image needs the host
  // allowlisted to render them at all.
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "uskkuyfnpoowcxuwfsdw.supabase.co", pathname: "/storage/v1/**" },
    ],
    // Next 16 requires every quality value a component asks for to be listed
    // here; anything else is silently coerced to the nearest allowed entry.
    // 75 is the default and fine for photographs. The marketing screenshots
    // ask for 95 because they are pictures of 12px UI text and one-pixel
    // rules, where 75's artifacts show as visible fringing around glyphs --
    // and where a soft screenshot reads as a soft product.
    qualities: [75, 95],
  },
  // The OCR pipeline uses native Node modules (PaddleOCR ONNX runtime, sharp,
  // Tesseract). Keep them external so Next doesn't try to bundle their native
  // binaries into the server build.
  serverExternalPackages: ["@gutenye/ocr-node", "onnxruntime-node", "sharp", "tesseract.js"],
  // The default "mobile" OCR models used to be read from
  // @gutenye/ocr-models/assets/*.onnx, resolved via that package's own
  // `import.meta.url`-based path logic. Both Next's own file tracer *and*
  // (confirmed by testing) Netlify's Next.js Runtime fail to include those
  // asset files in the deployed function even with outputFileTracingIncludes
  // set here, so every OCR request 502'd in production. Fixed at the source
  // instead: the mobile models are now committed to models/paddleocr-mobile/
  // and read via plain project-relative paths (see paddle.ts), matching the
  // server variant below, which was never affected by this problem.
  //
  // The OCR route statically fs.access()es the opt-in "server" model variant
  // (models/paddleocr-server/*.onnx, ~194MB combined, OCR_MODEL_VARIANT=server
  // -- off by default, see src/lib/ocr/engines/paddle.ts) to decide whether to
  // fall back to the bundled mobile model. Next's file tracer follows that
  // literal path regardless of the runtime env check and includes both
  // multi-hundred-MB files in the deployed function either way. Confirmed via
  // `next build` + inspecting the route's .nft.json trace: without this
  // exclude the OCR function traces to ~210MB, ~194MB of which is these two
  // unused-by-default files -- close enough to Netlify Functions' 250MB
  // (AWS Lambda) unzipped limit to risk failing deploys as OCR's other
  // dependencies grow. Remove this if the server variant is ever deployed
  // deliberately.
  // Next's file tracer resolves onnxruntime-node's platform-specific
  // template-literal require() (`../bin/napi-v6/${platform}/${arch}/...`) by
  // conservatively including every platform's .node binding it can find on
  // disk, not just the one the deployed Lambda (linux/x64) actually needs.
  // Same story for sharp's prebuilt binaries. None of these non-Linux
  // binaries are reachable at runtime in production; excluding them (plus
  // the eval harness's test fixture images, which have no business in a
  // production function bundle at all) trims dead weight from a bundle size
  // that's already tight against AWS Lambda's 50MB zipped limit (see
  // paddle.ts for the much bigger contributor to that budget).
  outputFileTracingExcludes: {
    "/api/ocr/parse": [
      "models/paddleocr-server/**",
      "node_modules/onnxruntime-node/bin/napi-v6/win32/**",
      "node_modules/onnxruntime-node/bin/napi-v6/darwin/**",
      // The tracer follows the .node addon's own ELF dependencies and pulls
      // in this 36MB sibling automatically -- excluded because paddle.ts
      // ships a gzip-compressed copy of the same file instead and
      // decompresses it at runtime (see that file for why: the raw file
      // alone is what pushed the deployed function's zipped size over AWS
      // Lambda's 50MB limit).
      "node_modules/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime.so.1",
      "node_modules/@img/sharp-win32-x64/**",
      "node_modules/@img/sharp-darwin-*/**",
      "scripts/ocr-eval/fixtures/**",
      // @gutenye/ocr-models ships its own default ONNX weights (~16MB) via
      // this assets/ dir, unconditionally imported (see ocr-models include
      // below) but never actually read -- ocr-worker/onnx-worker.mjs always
      // passes its own `models` option, so @gutenye/ocr-node's `create()`
      // never touches these paths (see paddle.ts for why bundled defaults
      // aren't used).
      "node_modules/@gutenye/ocr-models/assets/**",
    ],
  },
};

// Source maps only upload when SENTRY_AUTH_TOKEN is set (local + CI opt-in);
// without it this wrapper is a no-op passthrough of nextConfig. Kept
// unauthenticated by default so `next build` never needs network access to
// Sentry just to compile.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  silent: true,
  // Explicit, not left to the SDK default (security gaps pass, 3.5): source
  // maps exist only so Sentry can show readable stack traces, and are deleted
  // from the build once uploaded, so the browser never gets the original
  // source. `npm run check:bundle` fails if a .map file ever ships.
  sourcemaps: { deleteSourcemapsAfterUpload: true },
  webpack: {
    treeshake: {
      removeDebugLogging: true,
    },
    // Netlify's Next.js Runtime deploys each route as its own Lambda; this
    // project is already tight against Lambda's 50MB zipped limit on the OCR
    // route (see outputFileTracingExcludes above), so keep Sentry's own
    // instrumentation out of that route's bundle rather than auto-wrapping it.
    excludeServerRoutes: ["/api/ocr/parse"],
  },
});
