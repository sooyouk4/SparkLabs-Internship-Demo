/**
 * Product naming lives here and nowhere else.
 *
 * Everything in this build is fictional. `Bidsight` is the demo product,
 * `Northwind Ventures` is the fictional firm that operates it, and
 * `OpenTender Portal` stands in for the national procurement portal that the
 * original system pulled from.
 */
export const brand = {
  name: "Bidsight",
  /**
   * The firm running the tool — this is the display name of the default
   * workspace. Portfolio companies see their own name instead.
   */
  operator: "Northwind Ventures",
  tagline: "Only the tenders worth bidding on",
  subtitle: "Automated tender intake, document review and 30-point screening",
  /** Fictional source portal. Every URL in the demo points at example.test. */
  portal: "OpenTender Portal",
  portalUrl: "https://portal.example.test",
} as const;

/** Shown wherever a reader might mistake the fixtures for real records. */
export const SYNTHETIC_NOTICE =
  "Public demo — every agency, vendor, tender, person and document below is fictional.";
