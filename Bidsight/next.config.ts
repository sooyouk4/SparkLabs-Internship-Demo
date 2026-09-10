import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The rubric and company profile in criteria/*.md are read from disk at
  // runtime, so they can be edited without touching code. Next only bundles
  // files it can see statically, so they are listed explicitly — otherwise a
  // production build fails to find them.
  outputFileTracingIncludes: {
    "/**": ["./criteria/**"],
  },
};

export default nextConfig;
