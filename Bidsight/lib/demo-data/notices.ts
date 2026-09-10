/**
 * Synthetic tender fixtures.
 *
 * Everything here is invented. The agencies, references, budgets, contacts and
 * document text were written for this demo — nothing was copied, renamed or
 * derived from real procurement records.
 *
 * Each fixture carries the *content* of its attachments rather than a file.
 * `lib/doc-gen.ts` turns that content into real PDF/DOCX/HWPX/XLSX/ZIP/TXT
 * bytes at runtime, and the same extractors the original system used then read
 * those bytes back. The one exception is the legacy `.hwp` binary, which cannot
 * be authored here — that document is marked `simulated` and shown as such
 * everywhere it appears.
 *
 * Dates are relative so the D-day chips, urgency colours and submission-window
 * scores stay alive however long after this was written the demo is opened.
 */

export type DocFormat = "pdf" | "docx" | "hwpx" | "xlsx" | "zip" | "txt" | "hwp";

export type DocFixture = {
  /** Filename including extension — the role classifier reads this. */
  name: string;
  format: DocFormat;
  /**
   * Document body. For `xlsx` each line is one row with tab-separated cells;
   * for everything else each line is a paragraph.
   */
  body: string[];
  /**
   * The format cannot be generated locally, so `text` below stands in for what
   * the extractor would have produced. Always surfaced in the UI.
   */
  simulated?: boolean;
  /**
   * Generate the file but expect extraction to fail — a scanned document with
   * no text layer. Keeps the "attachment unreadable" path visible.
   */
  unreadable?: boolean;
  /** For `zip`: the entries packed inside. */
  entries?: { name: string; format: Exclude<DocFormat, "zip">; body: string[] }[];
};

export type NoticeFixture = {
  /** Tender reference, used as the row id. */
  id: string;
  title: string;
  agency: string;
  /** Set when the end user differs from the buying authority. */
  demandAgency?: string;
  orgType: "Public body" | "Private";
  /** Days from today until the tender closes. Negative means already closed. */
  closesInDays: number;
  noticedDaysAgo: number;
  /** Days from today until bids are opened. */
  opensInDays: number;
  /** Allocated budget, tax included (USD). */
  budget: number;
  estimatedPrice: number;
  contractMethod: string;
  bidMethod: string;
  /**
   * The portal's own classification. Deliberately wrong on some rows — in the
   * original data acceleration contracts were filed as "research services",
   * which is exactly why the screener is told to ignore this field.
   */
  category: string;
  /** Extra intake sources beyond the date sweep. */
  collectedVia?: string[];
  docs: DocFixture[];
};

const RANGE_SWEEP = "Date sweep";

export const NOTICE_FIXTURES: NoticeFixture[] = [
  /* ─────────────────────────────────────────────────────────────────────
     1. Strong fit — multi-year, staff-cost heavy, repeat buying authority
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "MEA-2026-00412",
    title: "National Founder Accelerator — Cohort 8 Delivery Partner",
    agency: "Meridian Enterprise Agency",
    orgType: "Public body",
    closesInDays: 21,
    noticedDaysAgo: 4,
    opensInDays: 23,
    budget: 780_000,
    estimatedPrice: 742_000,
    contractMethod: "Negotiated procedure",
    bidMethod: "Electronic submission",
    category: "Business support services",
    collectedVia: [RANGE_SWEEP, "accelerator", "startup"],
    docs: [
      {
        name: "Statement of Work.pdf",
        format: "pdf",
        body: [
          "MERIDIAN ENTERPRISE AGENCY",
          "National Founder Accelerator - Cohort 8",
          "Statement of Work",
          "",
          "1. Purpose",
          "The Agency seeks a delivery partner to design and operate the eighth cohort of the",
          "National Founder Accelerator. The partner will recruit and select early-stage startups,",
          "run a six-month acceleration programme, and connect participating companies to",
          "investors ahead of a closing showcase.",
          "",
          "2. Scope of work",
          "2.1 Open call, screening and selection of at least 24 startups.",
          "2.2 Delivery of a structured acceleration curriculum over 24 weeks.",
          "2.3 Mentor matching, with a minimum of 6 mentor sessions per company.",
          "2.4 Investor readiness coaching and a closing demo day.",
          "2.5 Outcome reporting against the indicators in section 5.",
          "",
          "3. Team",
          "The partner shall assign a dedicated team of 3 people for the duration of the contract,",
          "comprising one programme director and two programme managers.",
          "",
          "4. Working arrangements",
          "No on-site presence at Agency premises is required. Monthly progress reporting by",
          "video conference is sufficient. The partner hosts all programme activity at its own",
          "or partner venues.",
          "",
          "5. Performance indicators",
          "5.1 At least 24 companies complete the programme.",
          "5.2 No fewer than 20 companies secure an investor introduction.",
          "5.3 A published outcome report within 30 days of programme close.",
          "",
          "6. Contract period",
          "Twelve months from contract signature, extendable by two further periods of twelve",
          "months subject to annual review (1+1+1, maximum three years).",
          "",
          "7. Note on funding",
          "The delivery partner is not required to invest its own capital. Investor introductions",
          "and readiness coaching are the extent of the investment-related scope.",
        ],
      },
      {
        name: "Cost Breakdown.xlsx",
        format: "xlsx",
        body: [
          "National Founder Accelerator - Cohort 8\tCost breakdown\t",
          "Line\tDescription\tAmount (USD)",
          "1\tProgramme staff cost (3 FTE, 12 months)\t486000",
          "2\tMentor and expert fees\t96000",
          "3\tDemo day and showcase delivery\t72000",
          "4\tParticipant travel support\t24000",
          "5\tOverhead and management fee\t102000",
          "\tTotal\t780000",
          "\tStaff cost as share of total\t62%",
        ],
      },
      {
        name: "Evaluation Criteria.docx",
        format: "docx",
        body: [
          "Award criteria",
          "Technical quality 70 points, price 30 points.",
          "Technical quality is weighted towards prior delivery of comparable acceleration",
          "programmes and the credibility of the proposed investor network.",
          "Bidders must evidence at least two comparable engagements in the last three years.",
        ],
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────
     2. Strong fit — repeat client, small team, already at contract stage
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "HIF-2026-00187",
    title: "Harborview Investor Readiness Series 2026",
    agency: "Harborview Innovation Foundation",
    orgType: "Public body",
    closesInDays: 16,
    noticedDaysAgo: 9,
    opensInDays: 18,
    budget: 420_000,
    estimatedPrice: 398_000,
    contractMethod: "Negotiated procedure",
    bidMethod: "Electronic submission",
    category: "Business support services",
    collectedVia: [RANGE_SWEEP, "investor readiness"],
    docs: [
      {
        name: "Terms of Reference.hwpx",
        format: "hwpx",
        body: [
          "HARBORVIEW INNOVATION FOUNDATION",
          "Investor Readiness Series 2026 - Terms of Reference",
          "",
          "1. Background",
          "The Foundation has run an investor readiness series since 2023. This procurement",
          "covers the 2026 edition.",
          "",
          "2. Scope",
          "2.1 Recruit and select 60 participating startups across three intakes.",
          "2.2 Deliver 12 investor readiness rounds, including pitch coaching and deck review.",
          "2.3 Convene investors for each round and report on introductions made.",
          "2.4 Publish a cohort outcome summary at the end of the contract.",
          "",
          "3. Team",
          "A dedicated team of 2 is required: one programme manager and one programme lead.",
          "",
          "4. Working arrangements",
          "There is no on-site requirement. The partner attends Foundation premises only on",
          "event days.",
          "",
          "5. Performance indicators",
          "12 investor rounds delivered; at least 60 companies participating.",
          "",
          "6. Contract period",
          "From signature to 31 December 2026.",
        ],
      },
      {
        name: "Price Schedule.xlsx",
        format: "xlsx",
        body: [
          "Investor Readiness Series 2026\tPrice schedule\t",
          "Line\tDescription\tAmount (USD)",
          "1\tProgramme staff cost (2 FTE)\t252000",
          "2\tInvestor convening and venue\t54000",
          "3\tCoaching and expert fees\t60000",
          "4\tOverhead and management fee\t54000",
          "\tTotal\t420000",
          "\tStaff cost as share of total\t60%",
        ],
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────
     3. Private buyer, negotiable terms, no KPI stated
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "VMG-2026-0034",
    title: "Vantage Manufacturing Group — Supplier Open Innovation Programme",
    agency: "Vantage Manufacturing Group",
    orgType: "Private",
    closesInDays: 12,
    noticedDaysAgo: 6,
    opensInDays: 14,
    budget: 250_000,
    estimatedPrice: 250_000,
    contractMethod: "Direct negotiation",
    bidMethod: "Email submission",
    category: "Corporate innovation services",
    collectedVia: [RANGE_SWEEP, "startup"],
    docs: [
      {
        name: "Request for Proposal.pdf",
        format: "pdf",
        body: [
          "VANTAGE MANUFACTURING GROUP",
          "Supplier Open Innovation Programme - Request for Proposal",
          "",
          "1. Objective",
          "Vantage is seeking a partner to run an open innovation programme matching early-stage",
          "startups to production challenges across three business units.",
          "",
          "2. Scope",
          "2.1 Define challenge statements with each business unit.",
          "2.2 Run an open call and select startups for a proof-of-concept track.",
          "2.3 Facilitate matching sessions and support contracting between the unit and startup.",
          "2.4 Report on outcomes at programme close.",
          "",
          "3. Team",
          "A dedicated team of around 3 people is expected.",
          "",
          "4. Working arrangements",
          "No on-site presence is required. Fortnightly review meetings will be held remotely.",
          "",
          "5. Commercial",
          "Scope and team composition are open to negotiation. Vantage does not require the",
          "partner to make any financial investment in participating companies.",
          "",
          "6. Performance indicators",
          "Not specified at this stage. To be agreed during contracting.",
        ],
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────
     4. Good programme, but on-site obligation and a large team
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "RCF-2026-00251",
    title: "Creative Sector Venture Support Programme (KNOX Track)",
    agency: "Rothbury Cultural Fund",
    orgType: "Public body",
    closesInDays: 9,
    noticedDaysAgo: 11,
    opensInDays: 11,
    budget: 300_000,
    estimatedPrice: 288_000,
    contractMethod: "Negotiated procedure",
    bidMethod: "Electronic submission",
    category: "Cultural services",
    collectedVia: [RANGE_SWEEP, "venture"],
    docs: [
      {
        name: "Statement of Work.hwpx",
        format: "hwpx",
        body: [
          "ROTHBURY CULTURAL FUND",
          "Creative Sector Venture Support Programme (KNOX Track)",
          "Statement of Work",
          "",
          "1. Purpose",
          "To support creative-sector startups through a structured investor readiness and",
          "commercialisation track.",
          "",
          "2. Scope",
          "2.1 Recruit and select 40 creative-sector startups.",
          "2.2 Deliver monthly cohort sessions and one-to-one commercialisation coaching.",
          "2.3 Run four investor showcase events across the contract period.",
          "2.4 Monthly reporting to the Fund's programme office.",
          "",
          "3. Team",
          "The partner shall assign a dedicated team of 5 staff.",
          "",
          "4. Working arrangements",
          "The partner shall maintain on-site presence at the Fund's programme office for",
          "2 days per week for the duration of the contract. A minimum of 2 members of the",
          "dedicated team must be present on those days.",
          "",
          "5. Performance indicators",
          "Monthly participation rate of at least 30 per cent; four showcase events delivered.",
          "",
          "6. Contract period",
          "March 2026 to 12 December 2026.",
        ],
      },
      {
        name: "Proposal Preparation Guide.pdf",
        format: "pdf",
        body: [
          "Proposal preparation guide",
          "Bidders should address the scope of work section by section.",
          "Consortium bids are permitted. The lead partner must hold at least 51 per cent.",
          "Submissions are electronic only.",
        ],
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────
     5. Legacy .hwp attachment — simulated extraction, low confidence
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "TVE-2026-00098",
    title: "Thorne Valley Venture Camp — Operating Partner",
    agency: "Thorne Valley Enterprise Hub",
    orgType: "Public body",
    closesInDays: 6,
    noticedDaysAgo: 14,
    opensInDays: 8,
    budget: 180_000,
    estimatedPrice: 172_000,
    contractMethod: "Open procedure",
    bidMethod: "Electronic submission",
    category: "Business support services",
    collectedVia: [RANGE_SWEEP, "venture"],
    docs: [
      {
        name: "Statement of Work.hwp",
        format: "hwp",
        simulated: true,
        body: [
          "THORNE VALLEY ENTERPRISE HUB",
          "Venture Camp - Statement of Work",
          "Scope: recruit and run a residential venture camp for early-stage founders.",
          "Cohort size: 20 companies.",
          "(Table content could not be recovered from this document.)",
        ],
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────
     6. Big headline budget, mostly pass-through grant money
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "BEI-2026-00305",
    title: "Clean Energy Venture Bridge Programme",
    agency: "Bramwell Energy Institute",
    orgType: "Public body",
    closesInDays: 14,
    noticedDaysAgo: 7,
    opensInDays: 16,
    budget: 600_000,
    estimatedPrice: 585_000,
    contractMethod: "Negotiated procedure",
    bidMethod: "Electronic submission",
    category: "Environmental services",
    collectedVia: [RANGE_SWEEP, "venture"],
    docs: [
      {
        name: "Statement of Work.pdf",
        format: "pdf",
        body: [
          "BRAMWELL ENERGY INSTITUTE",
          "Clean Energy Venture Bridge Programme - Statement of Work",
          "",
          "1. Purpose",
          "To bridge clean-energy startups from prototype to first commercial deployment.",
          "",
          "2. Scope",
          "2.1 Open call and selection of up to 144 companies.",
          "2.2 Delivery of at least 300 mentoring sessions across the cohort.",
          "2.3 Administration of commercialisation sub-grants to selected companies.",
          "2.4 Quarterly reporting to the Institute.",
          "",
          "3. Team",
          "A dedicated team of 6 staff is required.",
          "",
          "4. Working arrangements",
          "Dedicated staff shall be resident on site at the Institute's innovation centre for the",
          "full contract period.",
          "",
          "5. Performance indicators",
          "At least 300 mentoring sessions; approximately 144 companies supported.",
          "",
          "6. Note",
          "The sub-grant fund is disbursed to participating companies and is not available for",
          "delivery costs.",
        ],
      },
      {
        name: "Budget Breakdown.xlsx",
        format: "xlsx",
        body: [
          "Clean Energy Venture Bridge Programme\tBudget breakdown\t",
          "Line\tDescription\tAmount (USD)",
          "1\tCommercialisation sub-grants to companies (pass-through)\t384000",
          "2\tProgramme staff cost\t126000",
          "3\tMentoring and expert fees\t48000",
          "4\tOverhead and management fee\t42000",
          "\tTotal\t600000",
          "\tStaff cost as share of total\t21%",
          "\tPass-through share of total\t64%",
        ],
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────
     7. Excluded — the delivery partner must invest its own capital
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "KMF-2026-00077",
    title: "Kestrel Media Fund — Accelerator Operator Selection",
    agency: "Kestrel Media Fund",
    orgType: "Public body",
    closesInDays: 3,
    noticedDaysAgo: 18,
    opensInDays: 5,
    budget: 90_000,
    estimatedPrice: 88_000,
    contractMethod: "Open procedure",
    bidMethod: "In-person submission",
    category: "Media services",
    collectedVia: [RANGE_SWEEP, "accelerator"],
    docs: [
      {
        name: "Tender Notice.pdf",
        format: "pdf",
        body: [
          "KESTREL MEDIA FUND",
          "Accelerator Operator Selection - Tender Notice",
          "",
          "1. Purpose",
          "To select an accelerator operator for the Fund's media venture track.",
          "",
          "2. Mandatory condition",
          "The selected operator shall deploy seed investment of not less than $100,000 of its",
          "own capital into companies selected for the track, and shall provide an investment",
          "commitment letter with its bid. Matching fund participation is required.",
          "",
          "3. Scope",
          "3.1 Recruit and select up to 12 media startups.",
          "3.2 Deliver a six-month acceleration track.",
          "3.3 Report on deployed capital quarterly.",
          "",
          "4. Submission",
          "Bids must be delivered in person to the Fund's office. Electronic submission is not",
          "accepted.",
        ],
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────
     8. EDGE CASE — startup keywords everywhere, scope is building maintenance
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "LCC-2026-00644",
    title: "Startup Hub Campus — Building Maintenance and HVAC Replacement",
    agency: "Loxley County Council",
    demandAgency: "Loxley Startup Hub",
    orgType: "Public body",
    closesInDays: 18,
    noticedDaysAgo: 3,
    opensInDays: 20,
    budget: 460_000,
    estimatedPrice: 441_000,
    contractMethod: "Open procedure",
    bidMethod: "Electronic submission",
    // Filed under business support, which is exactly the trap: the category
    // code says one thing and the scope of work says another.
    category: "Business support services",
    collectedVia: [RANGE_SWEEP, "startup"],
    docs: [
      {
        name: "Statement of Work.docx",
        format: "docx",
        body: [
          "LOXLEY COUNTY COUNCIL",
          "Startup Hub Campus - Building Maintenance and HVAC Replacement",
          "Statement of Work",
          "",
          "1. Purpose",
          "The Council requires a facilities management contractor for the Loxley Startup Hub",
          "campus, including replacement of the heating, ventilation and air conditioning plant",
          "in Buildings A and C.",
          "",
          "2. Scope of work",
          "2.1 Planned and reactive building maintenance across four buildings.",
          "2.2 Removal and replacement of HVAC plant in Buildings A and C.",
          "2.3 Cleaning services for common areas and meeting rooms.",
          "2.4 Security guard cover outside office hours.",
          "2.5 Groundskeeping and external repair works.",
          "",
          "3. Team",
          "The contractor shall provide a dedicated team of 4 maintenance staff.",
          "",
          "4. Working arrangements",
          "All staff work on site at the campus during operating hours.",
          "",
          "5. Note on tenants",
          "The campus houses startup tenants. The contractor has no role in tenant programmes,",
          "accelerator activity or business support; access to tenant units must be arranged",
          "through the Hub's operations desk.",
          "",
          "6. Contract period",
          "Twenty-four months from handover.",
        ],
      },
      {
        name: "Bill of Quantities.xlsx",
        format: "xlsx",
        body: [
          "Startup Hub Campus\tBill of quantities\t",
          "Line\tDescription\tAmount (USD)",
          "1\tHVAC plant supply and installation\t248000",
          "2\tPlanned maintenance labour\t118000",
          "3\tCleaning services\t54000",
          "4\tSecurity cover\t28000",
          "5\tGroundskeeping and repairs\t12000",
          "\tTotal\t460000",
        ],
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────
     9. EDGE CASE — accelerator in the title, scope is a video campaign
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "SDA-2026-00219",
    title: "Digital Accelerator Programme — Promotional Video and Campaign Production",
    agency: "Selkirk Digital Agency",
    orgType: "Public body",
    closesInDays: 11,
    noticedDaysAgo: 5,
    opensInDays: 13,
    budget: 140_000,
    estimatedPrice: 133_000,
    contractMethod: "Open procedure",
    bidMethod: "Electronic submission",
    category: "Business support services",
    collectedVia: [RANGE_SWEEP, "accelerator"],
    docs: [
      {
        name: "Statement of Work.docx",
        format: "docx",
        body: [
          "SELKIRK DIGITAL AGENCY",
          "Digital Accelerator Programme - Promotional Video and Campaign Production",
          "Statement of Work",
          "",
          "1. Purpose",
          "To produce promotional and publicity material for the Agency's Digital Accelerator",
          "Programme. The programme itself is delivered by a separate incumbent partner and is",
          "out of scope for this contract.",
          "",
          "2. Scope of work",
          "2.1 Production of six promotional videos, including scripting and post-production.",
          "2.2 Design and production of a printed brochure and campaign assets.",
          "2.3 Planning and delivery of a paid social media campaign across two channels.",
          "2.4 Press liaison and publication of a campaign results summary.",
          "",
          "3. Team",
          "A dedicated team of 2 is expected: one producer and one campaign manager.",
          "",
          "4. Working arrangements",
          "No on-site presence is required.",
          "",
          "5. Performance indicators",
          "Six videos delivered; campaign reach of at least 200,000 impressions.",
          "",
          "6. Note",
          "The contractor has no role in recruiting, selecting or coaching programme companies.",
        ],
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────
     10. Excluded — research report deliverable
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "CRD-2026-00133",
    title: "Regional Startup Ecosystem Benchmarking Study",
    agency: "Calderon Regional Development Board",
    orgType: "Public body",
    closesInDays: 13,
    noticedDaysAgo: 8,
    opensInDays: 15,
    budget: 120_000,
    estimatedPrice: 114_000,
    contractMethod: "Open procedure",
    bidMethod: "Electronic submission",
    category: "Research services",
    collectedVia: [RANGE_SWEEP, "startup"],
    docs: [
      {
        name: "Terms of Reference.docx",
        format: "docx",
        body: [
          "CALDERON REGIONAL DEVELOPMENT BOARD",
          "Regional Startup Ecosystem Benchmarking Study - Terms of Reference",
          "",
          "1. Purpose",
          "To commission a benchmarking study of the regional startup ecosystem against four",
          "comparator regions.",
          "",
          "2. Scope of work",
          "2.1 Literature review of comparable ecosystem studies.",
          "2.2 Design and administration of a survey instrument to 200 firms.",
          "2.3 Comparative analysis against four named comparator regions.",
          "2.4 Delivery of a final report and an executive summary.",
          "",
          "3. Deliverables",
          "An interim report at month three and a final research report at month six. No",
          "programme delivery, coaching or company support is in scope.",
          "",
          "4. Team",
          "A dedicated team of 3 researchers, including one lead researcher.",
          "",
          "5. Working arrangements",
          "No on-site presence is required.",
        ],
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────
     11. Scanned PDF — nothing extractable, screener must flag it
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "ATU-2026-00456",
    title: "Campus Venture Incubation Programme 2026",
    agency: "Ashgrove Technical University",
    orgType: "Public body",
    closesInDays: 8,
    noticedDaysAgo: 10,
    opensInDays: 10,
    budget: 210_000,
    estimatedPrice: 201_000,
    contractMethod: "Negotiated procedure",
    bidMethod: "Electronic submission",
    category: "Education support services",
    collectedVia: [RANGE_SWEEP, "incubation"],
    docs: [
      {
        name: "Statement of Work (scanned).pdf",
        format: "pdf",
        unreadable: true,
        body: [],
      },
      {
        name: "Tender Notice.txt",
        format: "txt",
        body: [
          "ASHGROVE TECHNICAL UNIVERSITY",
          "Campus Venture Incubation Programme 2026 - Tender Notice",
          "",
          "The University invites tenders for delivery of its campus venture incubation",
          "programme. The full statement of work is attached as a scanned document.",
          "",
          "Eligibility: bidders must evidence prior delivery of an incubation or acceleration",
          "programme within the last three years.",
          "Consortium bids are permitted.",
          "Submission is electronic only.",
        ],
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────
     12. ZIP bundle — the readable document is packed inside
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "NPA-2026-00512",
    title: "Port Logistics Open Innovation Challenge — Delivery Partner",
    agency: "Northgate Port Authority",
    orgType: "Public body",
    closesInDays: 15,
    noticedDaysAgo: 2,
    opensInDays: 17,
    budget: 340_000,
    estimatedPrice: 325_000,
    contractMethod: "Negotiated procedure",
    bidMethod: "Electronic submission",
    category: "Transport support services",
    collectedVia: [RANGE_SWEEP, "startup", "cohort"],
    docs: [
      {
        name: "Tender Pack.zip",
        format: "zip",
        body: [],
        entries: [
          {
            name: "Statement of Work.docx",
            format: "docx",
            body: [
              "NORTHGATE PORT AUTHORITY",
              "Port Logistics Open Innovation Challenge - Statement of Work",
              "",
              "1. Purpose",
              "To run an open innovation challenge matching logistics startups to operational",
              "problems across the port estate.",
              "",
              "2. Scope of work",
              "2.1 Define challenge statements with four operating divisions.",
              "2.2 Open call, screening and selection of a cohort of 10 startups.",
              "2.3 Deliver a 12-week proof-of-concept track with each selected company.",
              "2.4 Support contracting between the division and the startup where a pilot succeeds.",
              "2.5 Closing showcase and outcome report.",
              "",
              "3. Team",
              "A dedicated team of 2 is required.",
              "",
              "4. Working arrangements",
              "On-site presence is required for 1 person, 1 day per week, for site access and",
              "operational liaison.",
              "",
              "5. Performance indicators",
              "10 companies selected; at least 4 pilots reaching operational review.",
            ],
          },
          {
            name: "Bidder Declaration Form.docx",
            format: "docx",
            body: [
              "Bidder declaration form",
              "To be completed and signed by an authorised representative.",
              "Name of bidder: ____________________",
              "Signature: ____________________",
            ],
          },
        ],
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────
     13. Excluded — trade mission dressed as a startup programme
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "ATC-2026-00088",
    title: "Global Startup Trade Mission and Buyer Matching Programme",
    agency: "Aldermoor Trade Council",
    orgType: "Public body",
    closesInDays: 10,
    noticedDaysAgo: 12,
    opensInDays: 12,
    budget: 195_000,
    estimatedPrice: 188_000,
    contractMethod: "Open procedure",
    bidMethod: "Electronic submission",
    category: "Business support services",
    collectedVia: [RANGE_SWEEP, "startup", "global"],
    docs: [
      {
        name: "Statement of Work.pdf",
        format: "pdf",
        body: [
          "ALDERMOOR TRADE COUNCIL",
          "Global Startup Trade Mission and Buyer Matching Programme",
          "Statement of Work",
          "",
          "1. Purpose",
          "To organise two outbound trade missions and an associated buyer matching programme",
          "for exporting firms, including startups.",
          "",
          "2. Scope of work",
          "2.1 Identify and qualify overseas buyers in two target markets.",
          "2.2 Arrange and deliver two trade missions, including flights, accommodation booking",
          "    and the full itinerary for participating delegates.",
          "2.3 Operate a buyer matching desk at two trade fairs.",
          "2.4 Report export leads generated per participating firm.",
          "",
          "3. Team",
          "A dedicated team of 3 is required.",
          "",
          "4. Working arrangements",
          "No on-site presence at Council premises is required. Delegation travel is required.",
        ],
      },
    ],
  },

  /* ─────────────────────────────────────────────────────────────────────
     14. Already closed — keeps the "include closed tenders" filter honest
     ───────────────────────────────────────────────────────────────────── */
  {
    id: "MEA-2025-00961",
    title: "Regional Founder School — Delivery Partner (2025)",
    agency: "Meridian Enterprise Agency",
    orgType: "Public body",
    closesInDays: -12,
    noticedDaysAgo: 46,
    opensInDays: -10,
    budget: 265_000,
    estimatedPrice: 254_000,
    contractMethod: "Negotiated procedure",
    bidMethod: "Electronic submission",
    category: "Business support services",
    collectedVia: [RANGE_SWEEP, "startup"],
    docs: [
      {
        name: "Statement of Work.pdf",
        format: "pdf",
        body: [
          "MERIDIAN ENTERPRISE AGENCY",
          "Regional Founder School 2025 - Statement of Work",
          "",
          "1. Purpose",
          "Delivery of a regional founder school for pre-founding teams and early-stage startups.",
          "",
          "2. Scope",
          "2.1 Recruit and select 30 teams.",
          "2.2 Deliver a 10-week evening curriculum across three regional sites.",
          "2.3 Closing showcase and outcome report.",
          "",
          "3. Team",
          "A dedicated team of 2 is required.",
          "",
          "4. Working arrangements",
          "No on-site presence at Agency premises is required.",
          "",
          "5. Performance indicators",
          "30 teams recruited; at least 24 completing the programme.",
        ],
      },
    ],
  },
];

/**
 * Past awards, used by the settings screen to check whether the rubric's
 * ordering matched what actually happened. Invented, like everything else.
 */
export const AWARD_FIXTURES: {
  noticeId: string;
  title: string;
  company: string;
  amount: number;
  openedDaysAgo: number;
}[] = [
  {
    noticeId: "MEA-2025-00961",
    title: "Regional Founder School — Delivery Partner (2025)",
    company: "Northwind Ventures",
    amount: 241_000,
    openedDaysAgo: 10,
  },
  {
    noticeId: "HIF-2025-00142",
    title: "Harborview Demo Day 2025",
    company: "Northwind Ventures",
    amount: 372_000,
    openedDaysAgo: 96,
  },
  {
    noticeId: "SDA-2025-00191",
    title: "Digital Scale-up Programme (Pilot)",
    company: "Northwind Ventures",
    amount: 178_000,
    openedDaysAgo: 140,
  },
  {
    noticeId: "CRD-2025-00119",
    title: "Regional Startup Capability Programme (2025)",
    company: "Blackthorn Advisory Group",
    amount: 205_000,
    openedDaysAgo: 172,
  },
  {
    noticeId: "BEI-2025-00288",
    title: "Clean Energy Venture Readiness (2025)",
    company: "Ferrand Programme Partners",
    amount: 412_000,
    openedDaysAgo: 205,
  },
  {
    noticeId: "ATU-2025-00401",
    title: "Campus Venture Incubation Programme 2025",
    company: "Northwind Ventures",
    amount: 194_000,
    openedDaysAgo: 231,
  },
  {
    noticeId: "LCC-2025-00588",
    title: "Loxley Founder School (2025)",
    company: "Halcyon Delivery Co.",
    amount: 156_000,
    openedDaysAgo: 268,
  },
  {
    noticeId: "RCF-2025-00203",
    title: "Creative Founders Investor Clinic (2025)",
    company: "Northwind Ventures",
    amount: 268_000,
    openedDaysAgo: 294,
  },
  {
    noticeId: "NPA-2025-00477",
    title: "Port Logistics Open Innovation Challenge (2025)",
    company: "Blackthorn Advisory Group",
    amount: 311_000,
    openedDaysAgo: 320,
  },
  {
    noticeId: "ATC-2025-00061",
    title: "Global Startup Trade Mission (2025)",
    company: "Meridian Trade Services Ltd",
    amount: 181_000,
    openedDaysAgo: 348,
  },
  {
    noticeId: "TVE-2025-00072",
    title: "Thorne Valley Venture Camp (2025)",
    company: "Halcyon Delivery Co.",
    amount: 167_000,
    openedDaysAgo: 366,
  },
  {
    noticeId: "KMF-2025-00054",
    title: "Kestrel Media Accelerator (2025)",
    company: "Ferrand Programme Partners",
    amount: 84_000,
    openedDaysAgo: 392,
  },
];
