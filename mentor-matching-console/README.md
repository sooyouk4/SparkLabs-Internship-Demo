# Mentor Matching Console

Mentor Matching Console is a public demo of an internal platform I worked on during my software engineering internship at SparkLabs. The demo uses fictional companies, mentors, applicants, and meeting records in place of production data and integrations.

## What the Console Does

The console brings several parts of the mentor-matching process into one place:

- Search and review companies and mentors
- Manage applicants and program cohorts
- Review ranked mentor recommendations
- View match explanations and scores
- Filter candidates by eligibility, capacity, investment status, and conflicts
- Review and manage match requests
- Coordinate meeting scheduling and confirmation
- Keep track of meeting notes and follow-up
- Generate simulated email communication
- Import and export spreadsheet data
- Review activity history and reset demo data

All companies, founders, mentors, applicants, email addresses, meeting records, and matching results shown in the demo are fictional. 
 
## Project Background

Before this platform, mentor matching relied heavily on spreadsheets and manual review. 

As the number of participating companies grew, it became harder to consistently find relevant mentors and keep track of the matches, scheduling, and follow-up.

I built the console to bring those workflows into one system and make the matching process easier to review and manage. 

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
