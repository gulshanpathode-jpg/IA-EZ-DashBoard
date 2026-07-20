# PRODUCTION.md — Rules to Run the IA & EZ Dashboard

Operational rules for running this project in development and production.

## Prerequisites

- Node.js 18.18+ (Next.js 15 requirement); Node 20 LTS recommended.
- Access to the Neon Postgres database (same DB as the sibling `..\IA` project).
- A `.env` file in the project root (git-ignored, never commit it):

  ```
  DATABASE_URL=postgres://<user>:<password>@<neon-host>/<db>?sslmode=require
  ```

## Running in development

```bash
npm install        # only if node_modules is missing
npm run dev        # http://localhost:3001
```

- The app runs on **port 3001** so it can run alongside the IA dashboard (port 3000).
- **Never run `npm run build` while the dev server is running.** They share the
  `.next` folder and dev will start returning 500s. If that happens: stop dev,
  delete `.next`, restart dev.

## Running in production

```bash
npm run build      # with dev stopped (see rule above)
npm run start      # serves the production build on port 3001
```

## Rules & invariants

1. **Database access is read-only.** All API routes only SELECT. Never add
   INSERT/UPDATE/DELETE. For deployment, use a read-only Neon role.
2. **Timezone:** timestamps are stored in UTC; all day grouping/filtering must
   use `AT TIME ZONE 'Asia/Kolkata'` (IST). Keep any new queries consistent.
3. **Feedback metrics** must use only the latest submission per `result_id`
   (`DISTINCT ON (result_id) … ORDER BY created_at DESC`) — inspectors can
   re-submit.
4. **Secrets:** `.env`, `CLAUDE.md`, and `CONTEXT.md` are git-ignored. Never
   commit credentials or DB dumps.
5. **Raw payloads** (`payload` jsonb) are deliberately excluded from API
   responses and the UI — keep it that way.
6. **Sort keys** in `/api/runs` are whitelisted (`SORT_COLS`); malformed filter
   input is ignored, never surfaced as an error. Preserve both behaviors when
   editing filters.
7. CSV export is capped at 5,000 rows; runs table pages at 25 rows.

## Deploying (Vercel)

- Set `DATABASE_URL` as an environment variable (use a **read-only** Neon role).
- No other configuration is required; the app is a standard Next.js 15 App
  Router project.
- Recommended before first deploy: rotate the Neon password.
