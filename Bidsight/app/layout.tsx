import type { Metadata } from "next";
import { brand } from "@/lib/brand";
import "./globals.css";

/**
 * Fonts are self-hosted, not fetched.
 *
 * `next/font/google` downloads at build time, which would mean the demo could
 * not be built offline — and "npm install && npm run dev, nothing else" is the
 * point of this build. The woff2 files sit in `public/fonts/` with their SIL
 * OFL licences, so there is still no network call at build or at runtime. The
 * two that matter for first paint are preloaded; the Inter subsets for
 * non-Latin script load only when a glyph needs them.
 */

export const metadata: Metadata = {
  title: `${brand.name} — ${brand.tagline}`,
  description: `${brand.subtitle}. Public demo: all data is fictional.`,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full">
      <head>
        {/* The body face and the display face are both on screen at first
            paint. The rest are discovered from the stylesheet as needed. */}
        <link
          rel="preload"
          href="/fonts/inter-latin-wght-normal.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/Geist-Variable.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-full font-sans text-ink-900 antialiased">
        {/* First stop for a keyboard, ahead of the header's controls. */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-ink-900 focus:px-4 focus:py-2 focus:text-[13px] focus:font-medium focus:text-on-solid"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
