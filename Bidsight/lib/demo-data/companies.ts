/**
 * Synthetic portfolio companies.
 *
 * The original system carried a few hundred real portfolio companies pulled
 * from an internal registry. This demo ships twelve invented ones, which is
 * enough for the matching screen to have something to rank and group without
 * pretending to a scale that cannot be verified here.
 *
 * `default` is the operating workspace — the firm that runs the tool.
 */

import type { PresetId } from "@/lib/presets";

export type CompanyFixture = {
  id: string;
  name: string;
  preset: PresetId;
  status: "onboarding" | "active" | "suspended";
  /** Sector tags, used for display and for matching vocabulary. */
  sectors: string[];
  /** Short business-plan text; matching mines its recurring terms. */
  businessPlan: string;
  /** Track record; the track-record criterion and matching both read it. */
  profile: string;
  createdDaysAgo: number;
  onboardedDaysAgo: number | null;
};

export const COMPANY_FIXTURES: CompanyFixture[] = [
  {
    id: "harlowe-systems",
    name: "Harlowe Systems",
    preset: "systems",
    status: "active",
    sectors: ["Software", "Data"],
    businessPlan:
      "Harlowe Systems builds and modernises information systems for public bodies. " +
      "Our delivery focuses on case management platforms, records migration and data " +
      "integration across legacy systems. We run a platform practice and a data practice, " +
      "and most engagements combine a platform rebuild with a data migration workstream.",
    profile:
      "# Harlowe Systems — track record\n\n" +
      "## What we do\n\nPlatform builds, data migration and integration for public bodies.\n\n" +
      "## Repeat clients\n\n| Buying authority | Times | Years |\n| --- | --- | --- |\n" +
      "| Selkirk Digital Agency | 3 | 2023, 2024, 2026 |\n" +
      "| Loxley County Council | 2 | 2024, 2025 |\n\n" +
      "## Engagements\n\n| Buying authority | Engagement | Year |\n| --- | --- | --- |\n" +
      "| Selkirk Digital Agency | Licensing platform rebuild | 2026 |\n" +
      "| Loxley County Council | Records migration programme | 2025 |\n" +
      "| Northgate Port Authority | Operational data integration | 2024 |\n",
    createdDaysAgo: 240,
    onboardedDaysAgo: 236,
  },
  {
    id: "calder-loop",
    name: "Calder Loop",
    preset: "accelerator",
    status: "active",
    sectors: ["Cleantech", "Energy"],
    businessPlan:
      "Calder Loop runs acceleration and investor readiness programmes for clean energy and " +
      "circular economy startups. Our cohort model combines technical mentoring with " +
      "investor introductions, and we operate an energy transition demo day twice a year.",
    profile:
      "# Calder Loop — track record\n\n" +
      "## What we do\n\nCleantech acceleration and investor readiness.\n\n" +
      "## Repeat clients\n\n| Buying authority | Times | Years |\n| --- | --- | --- |\n" +
      "| Bramwell Energy Institute | 3 | 2023, 2025, 2026 |\n\n" +
      "## Engagements\n\n| Buying authority | Engagement | Year |\n| --- | --- | --- |\n" +
      "| Bramwell Energy Institute | Clean energy cohort | 2026 |\n" +
      "| Calderon Regional Development Board | Circular economy track | 2025 |\n",
    createdDaysAgo: 232,
    onboardedDaysAgo: 228,
  },
  {
    id: "veribright",
    name: "Veribright Labs",
    preset: "research",
    status: "active",
    sectors: ["Healthcare", "Data"],
    businessPlan:
      "Veribright Labs delivers evaluation studies and health data analysis. We specialise in " +
      "outcome evaluation for health services, survey design, and feasibility studies for " +
      "digital health deployments.",
    profile:
      "# Veribright Labs — track record\n\n" +
      "## What we do\n\nHealth service evaluation, survey design and feasibility studies.\n\n" +
      "## Engagements\n\n| Buying authority | Engagement | Year |\n| --- | --- | --- |\n" +
      "| Fairbrook Health Trust | Digital triage evaluation | 2026 |\n" +
      "| Calderon Regional Development Board | Regional health feasibility study | 2024 |\n",
    createdDaysAgo: 220,
    onboardedDaysAgo: 214,
  },
  {
    id: "redgrave-vance",
    name: "Redgrave & Vance",
    preset: "marketing",
    status: "active",
    sectors: ["Media", "Advertising"],
    businessPlan:
      "Redgrave & Vance is a communications agency working with public bodies on campaign " +
      "delivery, video production and channel management. We run brand campaigns end to end " +
      "and produce broadcast and social video in house.",
    profile:
      "# Redgrave & Vance — track record\n\n" +
      "## What we do\n\nPublic-sector campaigns, video production and channel management.\n\n" +
      "## Repeat clients\n\n| Buying authority | Times | Years |\n| --- | --- | --- |\n" +
      "| Selkirk Digital Agency | 2 | 2024, 2026 |\n\n" +
      "## Engagements\n\n| Buying authority | Engagement | Year |\n| --- | --- | --- |\n" +
      "| Selkirk Digital Agency | Digital inclusion campaign | 2026 |\n" +
      "| Rothbury Cultural Fund | Season launch campaign | 2025 |\n",
    createdDaysAgo: 215,
    onboardedDaysAgo: 210,
  },
  {
    id: "penfold-academy",
    name: "Penfold Academy",
    preset: "training",
    status: "active",
    sectors: ["Education", "Workforce"],
    businessPlan:
      "Penfold Academy designs and delivers vocational training and workforce upskilling " +
      "programmes. Our bootcamp model covers digital skills, and we run reskilling cohorts " +
      "for employers and public agencies.",
    profile:
      "# Penfold Academy — track record\n\n" +
      "## What we do\n\nVocational training, bootcamps and workforce upskilling.\n\n" +
      "## Repeat clients\n\n| Buying authority | Times | Years |\n| --- | --- | --- |\n" +
      "| Ashgrove Technical University | 2 | 2024, 2026 |\n\n" +
      "## Engagements\n\n| Buying authority | Engagement | Year |\n| --- | --- | --- |\n" +
      "| Ashgrove Technical University | Digital skills bootcamp | 2026 |\n" +
      "| Loxley County Council | Reskilling cohort | 2025 |\n",
    createdDaysAgo: 205,
    onboardedDaysAgo: 199,
  },
  {
    id: "tarn-mobility",
    name: "Tarn Mobility",
    preset: "systems",
    status: "active",
    sectors: ["Logistics", "Software"],
    businessPlan:
      "Tarn Mobility builds logistics and fleet software. We deliver route optimisation, " +
      "port and terminal operations platforms, and integration with existing transport " +
      "management systems.",
    profile:
      "# Tarn Mobility — track record\n\n" +
      "## What we do\n\nLogistics platforms and transport systems integration.\n\n" +
      "## Repeat clients\n\n| Buying authority | Times | Years |\n| --- | --- | --- |\n" +
      "| Northgate Port Authority | 3 | 2023, 2024, 2026 |\n\n" +
      "## Engagements\n\n| Buying authority | Engagement | Year |\n| --- | --- | --- |\n" +
      "| Northgate Port Authority | Terminal operations platform | 2026 |\n",
    createdDaysAgo: 198,
    onboardedDaysAgo: 190,
  },
  {
    id: "quillon-partners",
    name: "Quillon Partners",
    preset: "accelerator",
    status: "active",
    sectors: ["Fintech", "Software"],
    businessPlan:
      "Quillon Partners runs investor readiness and scale-up programmes for fintech and " +
      "enterprise software founders. We operate a pitch coaching practice and convene an " +
      "investor network across three markets.",
    profile:
      "# Quillon Partners — track record\n\n" +
      "## What we do\n\nInvestor readiness and scale-up programmes for fintech founders.\n\n" +
      "## Engagements\n\n| Buying authority | Engagement | Year |\n| --- | --- | --- |\n" +
      "| Harborview Innovation Foundation | Fintech investor track | 2026 |\n" +
      "| Meridian Enterprise Agency | Scale-up readiness cohort | 2025 |\n",
    createdDaysAgo: 186,
    onboardedDaysAgo: 180,
  },
  {
    id: "brightmoor-studio",
    name: "Brightmoor Studio",
    preset: "marketing",
    status: "active",
    sectors: ["Media", "Design"],
    businessPlan:
      "Brightmoor Studio produces content and design for cultural and creative clients. Our " +
      "work covers exhibition design, editorial content and campaign assets.",
    profile:
      "# Brightmoor Studio — track record\n\n" +
      "## What we do\n\nContent, design and campaign assets for cultural clients.\n\n" +
      "## Engagements\n\n| Buying authority | Engagement | Year |\n| --- | --- | --- |\n" +
      "| Rothbury Cultural Fund | Programme identity and assets | 2026 |\n" +
      "| Kestrel Media Fund | Editorial content programme | 2025 |\n",
    createdDaysAgo: 174,
    onboardedDaysAgo: 168,
  },
  {
    id: "linden-analytics",
    name: "Linden Analytics",
    preset: "research",
    status: "active",
    sectors: ["Data", "Policy"],
    businessPlan:
      "Linden Analytics delivers policy research and economic analysis. We run survey " +
      "programmes, benchmarking studies and impact evaluation for regional development bodies.",
    profile:
      "# Linden Analytics — track record\n\n" +
      "## What we do\n\nPolicy research, benchmarking and impact evaluation.\n\n" +
      "## Repeat clients\n\n| Buying authority | Times | Years |\n| --- | --- | --- |\n" +
      "| Calderon Regional Development Board | 3 | 2023, 2025, 2026 |\n\n" +
      "## Engagements\n\n| Buying authority | Engagement | Year |\n| --- | --- | --- |\n" +
      "| Calderon Regional Development Board | Regional benchmarking study | 2026 |\n" +
      "| Aldermoor Trade Council | Export impact evaluation | 2025 |\n",
    createdDaysAgo: 165,
    onboardedDaysAgo: 158,
  },
  {
    id: "fenwick-green",
    name: "Fenwick Green",
    preset: "training",
    status: "active",
    sectors: ["Cleantech", "Workforce"],
    businessPlan:
      "Fenwick Green runs green skills training for the energy transition. Our curriculum " +
      "covers retrofit, heat pump installation and grid maintenance, delivered as employer " +
      "cohorts.",
    profile:
      "# Fenwick Green — track record\n\n" +
      "## What we do\n\nGreen skills training and employer cohorts.\n\n" +
      "## Engagements\n\n| Buying authority | Engagement | Year |\n| --- | --- | --- |\n" +
      "| Bramwell Energy Institute | Retrofit skills programme | 2026 |\n",
    createdDaysAgo: 152,
    onboardedDaysAgo: 146,
  },
  {
    id: "aldermere-works",
    name: "Aldermere Works",
    preset: "accelerator",
    status: "onboarding",
    sectors: ["Manufacturing", "Hardware"],
    businessPlan:
      "Aldermere Works supports hardware and advanced manufacturing startups through " +
      "prototyping and production readiness. We are setting up a first accelerator cohort.",
    profile: "",
    createdDaysAgo: 21,
    onboardedDaysAgo: null,
  },
  {
    id: "sable-court",
    name: "Sable Court Consulting",
    preset: "research",
    status: "suspended",
    sectors: ["Policy"],
    businessPlan:
      "Sable Court Consulting delivers governance reviews and operating model design for " +
      "public bodies.",
    profile: "",
    createdDaysAgo: 310,
    onboardedDaysAgo: 300,
  },
];

/**
 * Seeded team comments, so the discussion thread is not empty on first open.
 * `author` is a fictional account handle on `example.test`.
 */
export const COMMENT_FIXTURES: {
  noticeId: string;
  author: string;
  authorName: string;
  stance: "good" | "bad" | "neutral";
  body: string;
  minutesAgo: number;
}[] = [
  {
    noticeId: "MEA-2026-00412",
    author: "r.okafor@example.test",
    authorName: "R. Okafor",
    stance: "good",
    body:
      "Same buying authority as cohorts 4 to 7, and the working arrangements are unchanged. " +
      "We should bid.",
    minutesAgo: 320,
  },
  {
    noticeId: "MEA-2026-00412",
    author: "j.lindqvist@example.test",
    authorName: "J. Lindqvist",
    stance: "neutral",
    body:
      "Worth pinning down the investor-introduction KPI in the proposal. Twenty of twenty-four " +
      "is achievable but only if we name the investor panel up front.",
    minutesAgo: 145,
  },
  {
    noticeId: "RCF-2026-00251",
    author: "j.lindqvist@example.test",
    authorName: "J. Lindqvist",
    stance: "bad",
    body:
      "Two days a week on site with two people is the whole problem. Unless the Fund will take " +
      "part-time attendance this is not worth the team.",
    minutesAgo: 780,
  },
  {
    noticeId: "BEI-2026-00305",
    author: "r.okafor@example.test",
    authorName: "R. Okafor",
    stance: "bad",
    body:
      "Headline value is misleading — nearly two thirds is sub-grant money that never touches " +
      "our margin. Full-time residency on top of that makes it the worst shape on the list.",
    minutesAgo: 1_540,
  },
  {
    noticeId: "LCC-2026-00644",
    author: "s.marchetti@example.test",
    authorName: "S. Marchetti",
    stance: "neutral",
    body:
      "Good example of why the title cannot be trusted. It reads like a hub programme and the " +
      "scope is plant replacement.",
    minutesAgo: 60,
  },
];
