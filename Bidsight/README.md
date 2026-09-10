# Bidsight

Bigsight is a public demo of an internal procurement screening platform I worked on during my software engineering internship at SparkLabs. The demo uses fictional procurement records, synthetic documents, and locally simulated workflows in place of production data and integrations.

## What the Platform Does

The platform brings several procurement review takss into one place:

- Review and filter public procurement postings
- Process attached procurement documents
- Score opportunities against evaluation criteria
- Review score breakdowns and qualification decisions
- Flag cases that need additional review
- Record reviewer decisions, notes, and comments
- Match relevant opportunities with companies
- Export screening results
- Review screening activity and history

All agencies, comapnies, people, procurement postings, attachments, comments, and screening results shown in the demo are fictional. 

## Project Background

Before this platform, procurement opportunities were reviewed manually and relevant information was tracked in spreadsheets. 

The goal was to make that process faster and more consistent by bringing procurement data, document processing, scoring, and review into one workflow. 

The original platform processed more than 2,000 public procurement postings per week.

While working on the platform, I tested four language models on the same procurement cases and used the results to improve the screening logic, reducing flase positives from 4 out of 6 cases to 0 out of 6. 

I also investigated issues in the screening pipeline. In one case, I found that 21 eligible postings were being excluded before scoring because of the order in which the data was filtered. I moved the initial filtering into SQL so the full set of qualifying postings could be processed. 

These examples refer to the original internal platform. The public demo uses synthetic records and deterministic local scoring.

## Public Demo Version

The public demo version does not include:

- Google login or company-domain authentication
- Production databases or storage
- Real procurement records
- Real company or portfolio data
- Real API keys, credentials, or production URLs
- Government procurement APIs
- Live language-model calls
- Production attachement downloads 
- Scheduled jobs, background sync, or internal company tools

These were replaced with:

- Local TypeScript fixtures
- Fictional agencies, companies, and procurement postings
- Local document parsing
- Deterministic local screnning logic
- Simulated procurement intake
- Simulated company hand-off workflows
- Local review and audit history
- A Reset Demo feature

The interface and main workflows were kept as close to the original product as reasonably possible.

## Tech Stack

- React
- TypeScript
- Tailwind CSS
- Next.js
- SheetJS
- Local document parsing utilities

## Running Locally

### Requirements

Make sure Node.js and npm are installed.

### Clone the Repository

```bash
git clone https://github.com/sooyouk4/SparkLabs-Internship-Demo.git
cd SparkLabs-Internship-Demo/Bidsight
npm install
npm run dev
```

Then open:

```text
http://localhost:3000
```

No login, `.env` file, database, or external API credentials are required.

## AI-Assisted Development

I built the original internal platform during my internship and later used Claude Code to help convert the codebase into a safe public demo.

I used it for codebase review, repetitive refactoring, translation, synthetic data generation, and testing support. I defined the requirements, reviewed the changes, tested the application locally, and made the final decisions about what was included in the public version.

## Author

**Sooyoung Kim**
University of California, Berkeley
