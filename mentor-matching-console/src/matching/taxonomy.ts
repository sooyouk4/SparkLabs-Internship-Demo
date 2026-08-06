// ============================================================================
//  Industry taxonomy — single source of truth.
//
//  The console and the matching engine both classify companies against this
//  list. Keeping it in one place is what stops the directory and the matcher
//  from drifting apart: in the original product the list was duplicated across
//  the UI and the intake parser, so newly added teams were classified against a
//  stale set of labels while hand-edited ones used the current set.
//
//  Design rule that matters for matching quality: `major` answers "which
//  industry does this company earn money in", never "which technology does it
//  use". A company automating jewelry design with generative models belongs to
//  Beauty, Fashion & Lifestyle — not to Deep Tech & AI. Technology lives in
//  `tech`, which is deliberately excluded from industry comparison.
// ============================================================================

/** Major industry → the sub-categories that are legal underneath it. */
export const INDUSTRY_TAX: Record<string, string[]> = {
  "Enterprise Software": [
    "Data & BI",
    "Horizontal SaaS",
    "HR & Recruiting",
    "Cybersecurity",
    "Marketing & Adtech",
    "Sales & CRM",
    "DevTools",
  ],
  "Media & Entertainment": [
    "Content Production",
    "Community & Social",
    "Gaming & Esports",
    "Advertising",
    "IP Licensing",
    "Music & Audio",
    "Video & Streaming",
    "Live Events",
  ],
  "Commerce & Retail": [
    "E-commerce",
    "Retail Tech",
    "Logistics & Fulfilment",
    "Packaging",
    "Cross-border",
    "Supply Chain",
    "D2C Brands",
  ],
  "Deep Tech & AI": [
    "AI Infrastructure",
    "AI Agents",
    "AR & VR",
    "IoT & Hardware",
    "Semiconductors",
    "Robotics",
  ],
  "Beauty, Fashion & Lifestyle": [
    "Beauty & Cosmetics",
    "Fashion Brands",
    "Fashion Marketplaces",
    "Jewelry & Accessories",
    "Lifestyle",
    "Pet Care",
  ],
  Healthcare: [
    "Digital Health",
    "Medical Devices",
    "Biotech & Pharma",
    "Clinical Software",
    "Mental Health",
  ],
  "Food & Agtech": ["Food Tech", "Agriculture", "Food Safety & Quality", "Restaurant Tech"],
  Fintech: [
    "Payments",
    "Lending & Credit",
    "Wealth & Investing",
    "Blockchain & Web3",
    "Insurance",
    "Accounting & Tax",
  ],
  Edtech: [
    "K-12 Learning",
    "Test Prep & Admissions",
    "Language Learning",
    "Workforce & Corporate Training",
    "Course Platforms",
  ],
  "Climate & Sustainability": [
    "Carbon & Energy",
    "Circular Economy",
    "Environmental Monitoring",
    "Advanced Materials",
    "Renewables",
  ],
  "Professional Services": [
    "Design (UX & Product)",
    "Brand & Spatial Design",
    "Consulting & Expert Networks",
    "M&A Advisory",
    "Venture Building",
    "Market Entry Advisory",
    "Localization",
    "Copy & Content",
  ],
  "Mobility, Logistics & Travel": [
    "Mobility",
    "Autonomous Driving",
    "Travel & Hospitality",
    "Freight & Fulfilment",
  ],
  Proptech: ["Brokerage & Property Management", "Interiors & Space", "Construction Tech"],
  "Industrial & Manufacturing": [
    "Smart Factory",
    "Manufacturing Automation",
    "Industrial Sensing",
    "Aerospace & Defense",
  ],
};

export const INDUSTRY_MAJORS: string[] = Object.keys(INDUSTRY_TAX);

/**
 * Technology tags — the means, not the market. These are kept out of the
 * industry comparison on purpose. Treating them as industry signal is exactly
 * the failure this project was built to fix: two companies that both "use
 * generative AI" are not in the same industry.
 */
export const INDUSTRY_TECH: string[] = [
  "AI & Agents",
  "AR & VR",
  "IoT & Hardware",
  "Semiconductors",
  "Robotics",
  "Computer Vision",
];

/** Business model — how the company sells, stored on `industryTax.model`. */
export const INDUSTRY_MODELS: string[] = [
  "SaaS",
  "Marketplace",
  "Commerce",
  "Hardware",
  "Platform",
  "Services & Consulting",
  "Media",
];

/** Legacy sub-category names kept mapping to their current names. */
export const INDUSTRY_SUB_ALIAS: Record<string, string> = {
  "K-12": "K-12 Learning",
  K12: "K-12 Learning",
  "Content & Media": "Content Production",
  Fashion: "Fashion Brands",
  Travel: "Travel & Hospitality",
  Automotive: "Mobility",
  Telemedicine: "Digital Health",
  Insurtech: "Insurance",
};

export interface IndustryTax {
  major: string;
  sub: string[];
  tech: string[];
  model: string[];
}

/**
 * Clean one classification against the list above: rename legacy sub-labels,
 * drop sub-labels that merely repeat the major, drop sub-labels that are not
 * legal under that major, and move any technology value that landed in `sub`
 * over to `tech` rather than discarding it.
 *
 * Returns null when the major is not in the list — an unrecognised major means
 * the classification failed, and silently keeping it would let an invented
 * label leak into industry comparison.
 */
export function normalizeIndustryTax(tax: Partial<IndustryTax> | null | undefined): IndustryTax | null {
  if (!tax || !tax.major) return null;
  const major = String(tax.major).trim();
  if (!INDUSTRY_TAX[major]) return null;

  const allow = INDUSTRY_TAX[major];
  const raw = Array.isArray(tax.sub) ? tax.sub.map((s) => String(s).trim()).filter(Boolean) : [];

  const sub = raw
    .map((s) => INDUSTRY_SUB_ALIAS[s] || s)
    .filter((s) => s !== major && allow.includes(s))
    .filter((s, i, arr) => arr.indexOf(s) === i);

  const tech = [
    ...(Array.isArray(tax.tech) ? tax.tech : []),
    ...raw.filter((s) => INDUSTRY_TECH.includes(s)),
  ]
    .map((s) => String(s).trim())
    .filter(Boolean)
    .filter((s, i, arr) => arr.indexOf(s) === i);

  const model = (Array.isArray(tax.model) ? tax.model : []).filter((m) => INDUSTRY_MODELS.includes(m));

  return { major, sub, tech, model };
}
