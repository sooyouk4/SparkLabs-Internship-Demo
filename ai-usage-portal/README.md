# AI Usage Portal — Demo

This repository contains a public demo of an internal AI Usage portal that I worked on during my software engineering internship at SparkLabs. 

The original platform was built to help teams understand where AI and SaaS spending was coming from, who owned each service, and which requests needed administrative attention.

For this public version, I removed the production Google login, database connections, company data, credentials, and external integrations. The demo uses fictional branding, synthetic data, and locally simulated workflows.

## What the Portal Does

The portal brings several operational tasks into one place:

- Track AI and SaaS spending by provider, division, and project
- Review budgets and projected monthly spending
- Manage API-key requests, approvals, issuance, and revocation
- Track subscriptions and uploaded billing records
- Review usage and member analytics
- Reconcile monthly spending
- Generate simulated reports
- Review administrative activity and stale resources

All people, projects, email addresses, API keys, subscriptions, and financial records shown in the demo are fictional.

## Project Background

Before this portal, the information was spread across provider dashboards, spreadsheets, and separate internal processes.

The goal was to make it easier to answer questions such as:

- Which team is responsible for this service?
- Which project should this cost be assigned to?
- Is this subscription still being used?
- Which requests are waiting for approval?
- Does the monthly report match the underlying records?
- Who has the API key that we could use for the project?

While working on the original platform, I also investigated and fixed several reporting and data issues. 

One reporting query was including historical payments instead of only the selected month, which caused monthly spending to be overstated by 56%.

In another case, I traced an incorrect provider total to a cents-versus-dollars conversion issue in the billing data.

These examples refer to the orignal internal platform. The public demo uses synthetic records and simulated integrations.

## Public Demo Version

The public demo version does not include:

- Google login or company-domain authentication
- Production databases
- Real employee or organization data
- Real API keys or credentials
- Real billing or invoice data
- Provider billing APIs
- Email or workplace messaging integrations
- Production URLs or internal company documentation

These were replaced with

- Local TypeScript fixtures
- Fictional users and projects
- Synthetic financial and usage data
- Masked demo credentials
- Simulated server actions
- Local upload and reporting workflows
- A Reset Demo feature

The interface and main workflows were kept as close to the original product as reasonably possible. 

The fictional company used in the application is **Northwind Labs**.

## Tech Stack

- Next.js 16
- React
- TypeScript
- Tailwind CSS
- Next.js App Router
- Server Components
- Server Actions

## Running locally

### Requirements 

Make sure Node.js and npm are installed. 

### Clone the repository

```bash
git clone https://github.com/soyouk4/SparkLabs-Internship-Demo.git
cd SparkLabs-Internship-Demo
npm install
npm run dev
```

Then open:

```text
http://localhost:3000
```

No login, `.env` file, database, or external API credentials are required.

## Resetting the Demo

Use the **Reset Demo** option inside the application to return the data to its original state after testing different workflows.

## AI-Assisted Development

I built the original internal platform during my internship and later used Claude Code to help convert the codebase into a safe public demo.

I used it for codebase review, repetitive refactoring, translation, synthetic data generation, and testing support. I defined the requirements, reviewed the changes, tested the application locally, and made the final decisions about what was included in the public version.

## Author 
**Sooyoung Kim**
University of California, Berkeley 
