import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

/*
 * Vercel builds Next projects into its own output format and does the file
 * tracing itself. `output: "standalone"` makes Next write the server and its
 * `package.json` into `.next/standalone/` instead, and the Vercel builder
 * then fails looking for `.next/package.json`:
 *
 *   ENOENT: no such file or directory, lstat '/vercel/build/.next/package.json'
 *
 * So the container settings are applied only when not building on Vercel.
 * `VERCEL` is set to "1" in every Vercel build and deployment environment.
 */
const onVercel = Boolean(process.env.VERCEL);

const nextConfig: NextConfig = {
  // ── Container builds only ────────────────────────────────────────────
  ...(onVercel
    ? {}
    : {
        /*
         * A self-contained server bundle in `.next/standalone`, which is what
         * the Dockerfile copies: `node server.js`, no install at the
         * destination, no package manager in the image.
         */
        output: "standalone" as const,

        /*
         * Trace from this directory, not from wherever Next guesses.
         *
         * Next walks up looking for a workspace root and will settle on a
         * parent directory if it finds one it likes. It did here: the bundle
         * came out at `.next/standalone/<parent>/<project>/server.js` instead
         * of `.next/standalone/server.js`, which breaks any Dockerfile that
         * copies the documented path.
         */
        outputFileTracingRoot: fileURLToPath(new URL(".", import.meta.url)),
      }),

  /*
   * The rubric and company profile in criteria/*.md are read from disk at
   * runtime, so they can be edited without touching code. Next only bundles
   * files it can see statically, so they are listed explicitly — otherwise a
   * production build fails to find them. This one is needed everywhere,
   * Vercel included.
   */
  outputFileTracingIncludes: {
    "/**": ["./criteria/**"],
  },
};

export default nextConfig;
