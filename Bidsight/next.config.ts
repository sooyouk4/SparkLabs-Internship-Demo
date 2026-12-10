import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /*
   * Build a self-contained server bundle in `.next/standalone`.
   *
   * This app has to run as one long-lived Node process — reviewer decisions
   * live on `globalThis` (see `lib/store.ts`), so every instance has its own
   * copy and a second instance would answer with different data. Standalone
   * output is what a container runs: `node server.js`, no `npm install` at
   * the destination, no package manager in the image.
   *
   * `next start` still works from the project root, so local use is
   * unchanged. See DEPLOY.md.
   */
  output: "standalone",

  /*
   * Trace from this directory, not from wherever Next guesses.
   *
   * Next walks up looking for a workspace root and will settle on a parent
   * directory if it finds one it likes. It did here: the standalone bundle
   * came out at `.next/standalone/<parent>/<project>/server.js` instead of
   * `.next/standalone/server.js`, which breaks any Dockerfile or deploy
   * script that copies the documented path.
   */
  outputFileTracingRoot: fileURLToPath(new URL(".", import.meta.url)),

  // The rubric and company profile in criteria/*.md are read from disk at
  // runtime, so they can be edited without touching code. Next only bundles
  // files it can see statically, so they are listed explicitly — otherwise a
  // production build fails to find them.
  outputFileTracingIncludes: {
    "/**": ["./criteria/**"],
  },
};

export default nextConfig;
