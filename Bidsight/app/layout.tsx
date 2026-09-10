import type { Metadata } from "next";
import { brand } from "@/lib/brand";
import "./globals.css";

/**
 * No web font.
 *
 * `next/font/google` downloads the font at build time, which means the demo
 * cannot be built offline — and "npm install && npm run dev, nothing else" is
 * the point of this build. The system stack is close enough in proportion and
 * costs nothing.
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
      <body className="min-h-full font-sans text-ink-900 antialiased">{children}</body>
    </html>
  );
}
