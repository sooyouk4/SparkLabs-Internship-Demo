// Worst-case datasets for the break-ui pass. Dev only: demo-store.js reads
// `?data=worst|empty|one|huge` from the URL, but only under `import.meta.env.DEV`,
// so none of this reaches a production build.
//
// Each dataset is a copy of the real demo data with display fields replaced,
// so IDs, taxonomy and request links still match and the matching engine runs
// as it does on the demo. The failures are spread across the first rows,
// because those are the rows on screen.

import { ALUMNI, COHORTS } from "./demo-data.js";

const LONG_DESCRIPTION =
  "We started as a two-person consultancy helping regional grid operators reconcile metering data, and the product grew out of the spreadsheets we kept rebuilding for every client. " +
  "Today the platform ingests interval data from smart meters, inverter telemetry from rooftop and community solar sites, and the operator's own SCADA exports, then reconciles them against settlement statements so the operator can see — per feeder, per hour — where generation, consumption and billing disagree. " +
  "The hard part is not the dashboard; it is the data. Meter IDs change when hardware is swapped, inverters report in local time without a timezone, and settlement files arrive late and get restated twice. " +
  "We built a matching layer that keeps a history of every identifier and reconciles restated files without double-counting, which is what our first three customers said they could not get from their existing vendors. " +
  "We are now piloting with a municipal utility (14,000 meters) and a community solar developer (38 sites), and we are looking for help with utility procurement cycles, pricing for public-sector buyers, and hiring our first solutions engineer.";

// Applicant overrides, keyed by id, in list order.
const APPLICANT_WORST = {
  // Row 1: the headline case keeps its company name so the matching story still
  // reads, but every contact field is at its worst.
  "a26-kestrel": {
    ceo: "Aleksandra Wiśniewska-Kowalczyk",
    email: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
    sector: ["AI", "Marketing", "Automation", "SaaS", "Video", "Creative tooling", "Adtech", "Brand safety", "E-commerce", "Generative media", "Computer vision", "B2B"],
  },
  // Row 2: long legal-style company name.
  "a26-halston": {
    company: "Halston Rail Marketplace Payments & Treasury Infrastructure GmbH",
    ceo: "Konstantin Oberhauser-Wettstein",
    email: "k.oberhauser-wettstein@halstonrail-payments-infrastructure.example.test",
  },
  // Row 3: shortest realistic values.
  "a26-thornfield": { company: "Qi", ceo: "Jo", email: "a@b.test" },
  // Row 4: CJK, no spaces.
  "a26-brightpath": { company: "王秀英教育科技", ceo: "王秀英", email: "xiuying@jiaoyu.example.test" },
  // Row 5: characters that must be escaped, and missing contact fields.
  "a26-orchard": { company: "Orchard & Oak <Beauty> Co.", ceo: "", email: "" },
  // Row 6: partial data — no industry, no problem, solution or target.
  "a26-ironvale": {
    sector: [], industryTax: undefined, vertical: [],
    problem: "", solution: "", target: "", problemFull: "", solutionFull: "", targetFull: "", oneliner: "",
  },
  // Row 7: a pasted 1,200-character description.
  "a26-solstice": { problem: LONG_DESCRIPTION, problemFull: LONG_DESCRIPTION },
  // Row 8: stacked Vietnamese diacritics.
  "a26-permafrost": { ceo: "Đặng Thị Ngọc Hân", company: "Nhà Thông Minh Đặng" },
  // Row 9: a newline pasted into a one-line field.
  "a26-mossglen": { company: "Mossglen Foods\nAgtech Division" },
};

// Mentor overrides: the ones that rank for the first applicants.
const ALUMNI_WORST = {
  "quillbank-studio": {
    company: "Quillbank Creative Technologies International Holdings",
    ceo: "Christopher Alexander Montgomery III",
    vertical: ["ad creative generation for multi-brand consumer packaged goods portfolios"],
  },
  "northgate-signal": {
    adviseTopics: ["GTM & Marketing", "B2B Sales", "Data & AI", "Product & PMF", "Fundraising", "Hiring", "International expansion", "Pricing", "Legal & IP", "Operations", "Partnerships", "Customer success"],
    mentorCapacity: 0,
  },
  "lanterna-learning": { company: "Lanterna Learning Assessment & Admissions Analytics Platform" },
  "lumen-atelier": { company: "L" },
  "ferrous-line": { ceo: "Seán O'Brien-Ó Súilleabháin" },
};

const clone = (x) => JSON.parse(JSON.stringify(x));
const patch = (row, over) => {
  if (!over) return row;
  const next = { ...row, ...over };
  if ("industryTax" in over && over.industryTax === undefined) delete next.industryTax;
  return next;
};

function worstCohorts() {
  return clone(COHORTS).map((c) => ({ ...c, applicants: c.applicants.map((a) => patch(a, APPLICANT_WORST[a.id])) }));
}
function worstAlumni() {
  return clone(ALUMNI).map((a) => patch(a, ALUMNI_WORST[a.id]));
}

/**
 * Returns { alumni, cohorts, keepRequest } for a dataset name, or null for the
 * normal demo. keepRequest filters the seeded requests.
 */
export function worstCaseData(kind) {
  switch (kind) {
    case "worst":
      return { alumni: worstAlumni(), cohorts: worstCohorts(), keepRequest: () => true };
    case "empty":
      return { alumni: clone(ALUMNI), cohorts: clone(COHORTS).map((c) => ({ ...c, applicants: [] })), keepRequest: () => false };
    case "one": {
      const cohorts = clone(COHORTS).map((c) => ({ ...c, applicants: c.id === "2026-forge" ? c.applicants.slice(0, 1) : [] }));
      let kept = 0;
      return { alumni: clone(ALUMNI), cohorts, keepRequest: () => kept++ < 1 };
    }
    case "huge": {
      // 1,000 applicants in one unpaginated cohort. Names repeat with a number,
      // the way an import of a long applicant sheet looks.
      const cohorts = clone(COHORTS).map((c) => {
        if (c.id !== "2026-forge") return c;
        const base = c.applicants;
        const rows = [];
        for (let i = 0; i < 1000; i++) {
          const b = base[i % base.length];
          rows.push(i < base.length ? b : { ...b, id: `${b.id}-${i}`, company: `${b.company} ${String(i).padStart(4, "0")}` });
        }
        return { ...c, applicants: rows };
      });
      return { alumni: clone(ALUMNI), cohorts, keepRequest: () => true };
    }
    default:
      return null;
  }
}

export const DATASETS = [
  ["", "Demo data"],
  ["worst", "Worst case"],
  ["empty", "Empty"],
  ["one", "One"],
  ["huge", "1,000 rows"],
];
