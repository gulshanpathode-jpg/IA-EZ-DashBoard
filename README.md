# IA & EZ Dashboard

Analytics dashboard for the **Smart Fill — EZ & Inspector ADE** AI verifier.
The AI describes inspection photos, references them while answering form
questions (Qwen), and inspectors review the answers. This dashboard gives the
full picture: volume by platform (IA / EZ), form types, stage-level latency,
photo-description throughput, and answer quality from inspector feedback.

## Stack

- **Next.js 15** (App Router) + **React 19**
- **Recharts** for charts
- **pg** (node-postgres) → Neon Postgres (`inspection_results` + `inspection_feedback`), server-side only
- Hand-written CSS design system (light + dark, responsive)

## Run

```bash
npm install
# put the Neon connection string in .env (see .env.example)
npm run dev     # http://localhost:3001
```

## Features

- **Overview KPIs** — runs, jobs, platform split, stage timings (total /
  image-referencing / Qwen), photos described, questions answered, review
  coverage, AI accuracy.
- **Platforms & Forms** — daily volume stacked by platform, platform donut,
  top work codes, activity by hour (IST).
- **Performance** — stage latency trends, total-time histogram, per-day time
  composition (image vs Qwen vs overhead).
- **Review Quality** — decision donut (matched / accepted / rejected),
  per-section decision breakdown.
- **Runs Explorer** — server-side pagination, sorting, search (job ID / work
  code), reviewed filter, CSV export.
- **Run detail drawer** — per-photo AI descriptions (expandable, with photo ID,
  label, per-photo time and status), AI answers with referenced photos, and
  inspector feedback (AI vs inspector vs final, per-run accuracy).
- Global filters: date range (IST), platform, work code. Light/dark theme.

## API

| Route | Purpose |
|---|---|
| `GET /api/metrics` | all aggregations (accepts `from`, `to`, `platform`, `work_code`) |
| `GET /api/runs` | paginated run list (`q`, `reviewed`, `sort`, `dir`, `page`, `pageSize`, `format=csv`) |
| `GET /api/runs/:resultId` | full run detail: photos, answers, feedback |

All SQL is parameterized and read-only; the connection string never reaches the
browser.

## Notes

- `platform` is NULL/empty on older rows (known upstream tagging bug) — those
  are shown as **Unknown** until backfilled.
- Feedback can be re-submitted; metrics count only the **latest** submission
  per run.
- All dates group by the **IST** calendar day.
