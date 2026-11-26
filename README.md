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

The PostgreSQL schema lives in `database/schema.sql` and is applied through
Prisma. The form POSTs to `/api/engagements` and stores the Engagement, Factory,
Negotiation, and Order records in the `sawadee` schema.

## Database Setup

1. Copy `.env.example` to `.env` and set `DATABASE_URL`. Include
   `?schema=sawadee`.
2. Generate the Prisma client and apply the canonical migration:

```bash
npx prisma generate
npm run db:migrate
```

3. Start the app:

```bash
npm run dev
```

If the database was already created directly from `database/schema.sql`, baseline
the migration instead of applying it:

```bash
npx prisma migrate resolve --applied 20261126110000_init
```

Prisma owns the typed client, while `prisma/migrations/20261126110000_init/migration.sql`
remains the canonical database definition for generated columns, checks,
triggers, and the reporting view.
