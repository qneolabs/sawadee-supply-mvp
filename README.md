# Sawadee Supply Platform

> **Mantra:** If it's not in the database, it didn't happen.

## Project Goal
Sawadee Supply is a transparent, buyer-side sourcing agency bridging Thailand and China. We eliminate hidden markups and factory kickbacks by providing open-book pricing, verified factory data, and strict no-rebate declarations.

## MVP Features
- Internal Engagement Record tool (mobile-first)
- Transparent Landed Cost Calculator (factoring Thailand's 2026 tax rules)
- Verified Factory Database with No-Rebate tracking

## Tech Stack
- **Frontend:** Next.js, TypeScript, Tailwind CSS
- **Backend/Database:** PostgreSQL
- **Deployment:** TBD

## Setup / Run Instructions
```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

The PostgreSQL schema lives in `database/schema.sql`; the app currently logs the
completed engagement record to the browser console until the database connection
is added.
