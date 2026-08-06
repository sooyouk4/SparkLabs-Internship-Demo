# Mentor Matching Console

Mentor Matching Console is an internal platform that I built during my software engineering internship to help the accelerator-batch team to reivew comapnies, identify relevant mentors, and manage the matching process in one place. 

This repository contains a public demo version of the platform. All comapny names, people, email address, programs, meeting records, and matching results are fictional.

## Project Background

The original mentor matching process relied on a spreadsheets and manual review. As the number of participating companies grew, it became harder to consistently find relevant mentors and keep track of introductions, scheduling, and follow-up communication.

I built this console to bring those workflows into one system. The platform includes a searable company directory, rakned mentor recommendations, match review tools, scheduling, meeting tracking, and generated email communication.

## Features

- Searchable company and mentor directory
- Applicant and cohort management
- Ranked mentor recommendations
- Match explanations and score detials
- Filters for eligibility, capacity, investment status, and conflicts
- Match requrest and review workflow
- Meeting scheduling and confirmation
- Simulated email outbox
- CSV and spreadsheet import and export
- Local activit history and demo-data reset

## Matching Approach

The first matching approach relied heavily on shared keywords. This sometimes gave high scores to companies that used similar technology terms but operated in unrelated industries.

For example, two comapnies could both mention AI, automation, and design while serving completely different markets.

To improve the results, I seperated technology-related keywords from industry relevance. The matching workflow compares industry classifications and business verticals, then lowers the score of companies that share surface-level technology temrs but operate in unrelated markets.

The original internal platform used taxonomy-based scoring followed by the language-model reranking. In this public demo, the matching workflow is recreated with deterministic local logic, so it does not require an external model or API key.

## Public Demo Version

The public demo version does not include:

- Google login or company-domain authentication
- Production databases or storage
- Real company, founder, mentor, or applicant data
- Real API keys, credentials, or production URLs
- Live language-model calls
- Email delivery, calendar, video meeting, or messaging integrations
- Scheduled jobs, background sync, or internal company tools

These were replaced with:

- Synthetic companies, mentors, applicants, and meeting records
- Local browser storage
- Deterministic matching logic
- Simulated email delivery
- Fictional meeting links
- Local spreadsheet import and export
- A Reset Demo feature

The interface and main workflows were kept as close to the original product as reasonably possible.

The fictional company used in the application is **Northwind Labs**.

## Tech Stack

- React
- Vite
- JavaScript and TypeScript
- SheetJS
- LocalStorage
- ESLint

## Running Locally

### Requirements

Make sure Node.js and npm are installed.

### Clone the Repository

```bash
git clone https://github.com/sooyouk4/SparkLabs-Internship-Demo.git
cd SparkLabs-Internship-Demo/mentor-matching-console
npm install
npm run dev
```

Then open:

```text
http://localhost:5173
```

No login, `.env` file, database, or external API credentials are required.

## Demo Notes

Email messages are generated and stored in a local outbox but are not delivered.

Meeting links use the fictional example.test domain and do not connect to a real video service.

Matching results are deterministic, meaning the same input produces the same ranking and explanation each time.

## AI-Assisted Development

I built the original internal platform during my internship and later used Claude Code to help convert the codebase into a safe public demo.

I used it for codebase review, repetitive refactoring, translation, synthetic data generation, and testing support. I defined the requirements, reviewed the changes, tested the application locally, and made the final decisions about what was included in the public version.

## Author

**Sooyoung Kim**
University of California, Berkeley
