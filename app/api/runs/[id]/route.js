import { NextResponse } from 'next/server';
import { query } from '@/lib/db.mjs';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Full detail for one run: meta + photo descriptions + AI answers + feedback.
// `payload` is intentionally excluded (raw request body, not needed in the UI).
export async function GET(request, { params }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id || '')) {
      return NextResponse.json({ error: 'Invalid result id' }, { status: 400 });
    }

    const [run, feedback] = await Promise.all([
      query(
        `
        SELECT
          r.result_id,
          r.job_id,
          CASE WHEN r.platform IN ('IA','EZ') THEN r.platform ELSE 'Unknown' END AS platform,
          r.work_code,
          TO_CHAR(r.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS')          AS created_at,
          TO_CHAR(r.request_received_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS') AS request_received_at,
          TO_CHAR(r.completed_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS')        AS completed_at,
          ROUND(r.processing_time_sec::numeric, 2)        AS total_s,
          ROUND(r.image_description_time_sec::numeric, 2) AS image_s,
          ROUND(r.qwen_time_sec::numeric, 2)              AS qwen_s,
          r.photo_descriptions,
          r.answers
        FROM inspection_results r
        WHERE r.result_id = $1
        LIMIT 1
      `,
        [id]
      ),
      query(
        `
        SELECT body,
               TO_CHAR(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS') AS created_at
        FROM inspection_feedback
        WHERE result_id = $1
        ORDER BY created_at DESC
      `,
        [id]
      ),
    ]);

    if (run.rows.length === 0) {
      return NextResponse.json({ error: 'Run not found' }, { status: 404 });
    }

    const row = run.rows[0];
    const photos = Array.isArray(row.photo_descriptions) ? row.photo_descriptions : [];
    const answers = Array.isArray(row.answers) ? row.answers : [];

    // Latest feedback submission counts; earlier ones are kept as history.
    const latest = feedback.rows[0] || null;
    const items = latest && Array.isArray(latest.body) ? latest.body : [];
    const matched = items.filter((i) => i.decision === 'matched').length;
    const accepted = items.filter((i) => i.decision === 'accept').length;
    const rejected = items.filter((i) => i.decision === 'reject').length;

    return NextResponse.json({
      meta: {
        resultId: row.result_id,
        jobId: row.job_id,
        platform: row.platform,
        workCode: row.work_code,
        createdAt: row.created_at,
        requestReceivedAt: row.request_received_at,
        completedAt: row.completed_at,
        totalS: row.total_s === null ? null : Number(row.total_s),
        imageS: row.image_s === null ? null : Number(row.image_s),
        qwenS: row.qwen_s === null ? null : Number(row.qwen_s),
      },
      photos: [...photos].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
      answers,
      feedback: latest
        ? {
            submittedAt: latest.created_at,
            submissions: feedback.rows.length,
            items,
            summary: {
              total: items.length,
              matched,
              accepted,
              rejected,
              accuracy: items.length > 0
                ? Math.round(((matched + accepted) / items.length) * 1000) / 10
                : null,
            },
          }
        : null,
    });
  } catch (err) {
    console.error('run detail error:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
