# Sawadee Supply Platform

> **Mantra:** If it's not in the database, it didn't happen.

## Project Goal

Sawadee Supply is a transparent, buyer-side sourcing agency bridging Thailand
and China. We eliminate hidden markups and factory kickbacks by providing
open-book pricing, verified factory data, and strict no-rebate declarations.

## MVP Features

- Internal Engagement Record tool (mobile-first)
- Transparent Landed Cost Calculator (factoring Thailand's 2026 tax rules)
- Verified Factory Database with No-Rebate tracking

## Tech Stack

- **Frontend:** Next.js 16, TypeScript, Tailwind CSS
- **Backend:** Next.js Route Handlers
- **Database:** PostgreSQL (Neon in development)
- **ORM:** Prisma 7 with the PostgreSQL driver adapter
- **Deployment:** TBD

## Local Setup

These instructions use **Windows PowerShell**. Run every command from the
repository root.

```powershell
cd "C:\Developer\Sawadee Supply"
```

### 1. Create `.env`

Copy the template and open it:

```powershell
Copy-Item .env.example .env
notepad .env
```

Set the real PostgreSQL connection string:

```dotenv
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DATABASE?sslmode=verify-full&schema=sawadee"
```

Replace `USER`, `PASSWORD`, `HOST`, and `DATABASE` with the values from your
database provider.

For Neon:

- Copy the connection string from the Neon **Connect** dialog.
- Keep `schema=sawadee` in the URL.
- `sslmode=verify-full` is recommended. `sslmode=require` also works but newer
  `pg` versions warn about its implicit verification behavior.
- If migrations time out through Neon's pooled host, use the direct host for the
  migration command (remove `-pooler` from the hostname).

> `.env` is gitignored and must never be committed. Only `.env.example` is
> tracked.

### 2. Install dependencies

```powershell
npm install
```

`npm install` runs `prisma generate` automatically through the `postinstall`
script. If the generated client is ever missing, run:

```powershell
npm run db:generate
```

### 3. Run Prisma migrations

Check the migration status first:

```powershell
npx prisma migrate status
```

Apply pending migrations:

```powershell
npm run db:migrate
```

This runs:

```powershell
npx prisma migrate deploy
```

Expected successful output includes:

```text
All migrations have been successfully applied.
```

Then confirm:

```powershell
npx prisma migrate status
```

It should report:

```text
Database schema is up to date!
```

**Use `migrate deploy`, not `migrate dev`.** The initial migration is the
canonical SQL schema from [`database/schema.sql`](database/schema.sql), including
generated columns, CHECK constraints, triggers, and the landed-cost view.
`migrate dev` may try to alter database features Prisma cannot represent.

If your database already contains the tables created directly from
`database/schema.sql`, mark the existing schema as the baseline instead of
applying it again:

```powershell
npx prisma migrate resolve --applied 20261126110000_init
```

### 4. Start the development server

```powershell
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Next.js will print the actual URL if port 3000 is already occupied. Stop the
server with `Ctrl+C`.

### 5. Optional production checks

Stop `npm run dev` before building, so both processes do not contend for the
same `.next` directory.

```powershell
npm run lint
npm run build
npm start
```

## Database and API

- Tables live in the PostgreSQL `sawadee` schema.
- Prisma models: `Factory`, `Engagement`, `Negotiation`, `Order`, `Inspection`,
  and `Declaration`.
- The engagement form POSTs to `/api/engagements`.
- A successful save creates or reuses the factory, then inserts the engagement,
  negotiation, and order in one transaction.
- PostgreSQL computes the landed-cost fields (`factory_invoice_thb`,
  `duty_amount_thb`, `vat_amount_thb`, and `landed_cost_thb`) from the stored
  inputs.
- Prisma marks generated columns as `@ignore`; the SQL migration remains the
  source of truth for them.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Missing script: "dev"` | You are in the wrong directory. `cd "C:\Developer\Sawadee Supply"`. |
| `P1013: The provided database string is invalid` | Check `.env` for an unmatched quote. The URL must be inside one pair of double quotes. |
| `P1001` or connection timeout | Confirm the database is awake and reachable; check the host, password, and `sslmode`. |
| Migration times out on Neon | Retry with the direct (non-`-pooler`) host for the migration command. |
| Prisma client import errors | Run `npm run db:generate`. |
| Port 3000 already in use | Check with `Get-NetTCPConnection -LocalPort 3000`, or run `npm run dev -- --port 3001`. |
