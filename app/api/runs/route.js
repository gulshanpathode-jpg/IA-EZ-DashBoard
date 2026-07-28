import { NextResponse } from 'next/server';
import { query } from '@/lib/db.mjs';
import { parseFilters, PLATFORM_NORM } from '@/lib/filters.mjs';

export const dynamic = 'force-dynamic';

// Whitelisted sort keys → SQL expressions (never interpolate user input).
const SORT_COLS = {
  created_at: 'r.created_at',
  total_s: 'r.processing_time_sec',
  image_s: 'r.image_description_time_sec',
  qwen_s: 'r.qwen_time_sec',
  photos: `CASE WHEN jsonb_typeof(r.photo_descriptions) = 'array' THEN jsonb_array_length(r.photo_descriptions) ELSE 0 END`,
  questions: `CASE WHEN jsonb_typeof(r.answers) = 'array' THEN jsonb_array_length(r.answers) ELSE 0 END`,
  job_id: 'r.job_id',
};

const CSV_CAP = 5000;

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const f = parseFilters(searchParams);
    const clauses = [...f.clauses];
    const params = [...f.params];

    const q = (searchParams.get('q') || '').trim();
    if (q) {
      params.push(`%${q}%`);
      clauses.push(`(r.job_id ILIKE $${params.length} OR r.work_code ILIKE $${params.length})`);
    }

    const reviewed = searchParams.get('reviewed');
    if (reviewed === 'yes') {
      clauses.push(`EXISTS (SELECT 1 FROM inspection_feedback f WHERE f.result_id = r.result_id)`);
    } else if (reviewed === 'no') {
      clauses.push(`NOT EXISTS (SELECT 1 FROM inspection_feedback f WHERE f.result_id = r.result_id)`);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

    const sortKey = SORT_COLS[searchParams.get('sort')] ? searchParams.get('sort') : 'created_at';
    const dir = searchParams.get('dir') === 'asc' ? 'ASC' : 'DESC';
    const orderBy = `ORDER BY ${SORT_COLS[sortKey]} ${dir} NULLS LAST, r.id DESC`;

    const isCsv = searchParams.get('format') === 'csv';
    const pageSize = isCsv
      ? CSV_CAP
      : Math.min(100, Math.max(5, parseInt(searchParams.get('pageSize'), 10) || 25));
    const page = isCsv ? 1 : Math.max(1, parseInt(searchParams.get('page'), 10) || 1);
    const offset = (page - 1) * pageSize;

    const listSql = `
      SELECT
        r.result_id,
        r.job_id,
        ${PLATFORM_NORM} AS platform,
        r.work_code,
        TO_CHAR(r.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS') AS created_at,
        ROUND(r.processing_time_sec::numeric, 1)        AS total_s,
        ROUND(r.image_description_time_sec::numeric, 1) AS image_s,
        ROUND(r.qwen_time_sec::numeric, 1)              AS qwen_s,
        CASE WHEN jsonb_typeof(r.photo_descriptions) = 'array'
             THEN jsonb_array_length(r.photo_descriptions) ELSE 0 END AS photos,
        CASE WHEN jsonb_typeof(r.answers) = 'array'
             THEN jsonb_array_length(r.answers) ELSE 0 END AS questions,
        fb.items AS feedback_items
      FROM inspection_results r
      LEFT JOIN (
        SELECT DISTINCT ON (result_id) result_id,
               CASE WHEN jsonb_typeof(body) = 'array' THEN jsonb_array_length(body) ELSE 0 END AS items
        FROM inspection_feedback
        ORDER BY result_id, created_at DESC
      ) fb ON fb.result_id = r.result_id
      ${where}
      ${orderBy}
      LIMIT ${pageSize} OFFSET ${offset}
    `;

    const [list, count] = await Promise.all([
      query(listSql, params),
      query(`SELECT COUNT(*)::int AS n FROM inspection_results r ${where}`, params),
    ]);

    if (isCsv) {
      const cols = [
        'result_id', 'job_id', 'platform', 'work_code', 'created_at_ist',
        'total_s', 'image_s', 'answer_s', 'photos', 'questions', 'feedback_items',
      ];
      const lines = [cols.join(',')];
      for (const r of list.rows) {
        lines.push([
          r.result_id, csv(r.job_id), csv(r.platform), csv(r.work_code), r.created_at,
          r.total_s ?? '', r.image_s ?? '', r.qwen_s ?? '', r.photos, r.questions,
          r.feedback_items ?? '',
        ].join(','));
      }
      return new NextResponse(lines.join('\r\n'), {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="ia-ez-runs-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    return NextResponse.json({
      rows: list.rows,
      total: count.rows[0].n,
      page,
      pageSize,
      sort: sortKey,
      dir: dir.toLowerCase(),
    });
  } catch (err) {
    console.error('runs error:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

function csv(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
