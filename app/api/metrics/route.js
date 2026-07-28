import { NextResponse } from 'next/server';
import { query } from '@/lib/db.mjs';
import { parseFilters, whereSql, andSql, IST_DAY, PLATFORM_NORM } from '@/lib/filters.mjs';

// Always run fresh (no static caching) since data changes.
export const dynamic = 'force-dynamic';

// Inspectors can re-submit feedback for the same run; only the latest
// submission per result counts toward quality metrics.
const LATEST_FB = `
  SELECT DISTINCT ON (result_id) result_id, body
  FROM inspection_feedback
  WHERE jsonb_typeof(body) = 'array'
  ORDER BY result_id, created_at DESC
`;

const TIME_BUCKETS = [15, 30, 45, 60, 90, 120];
const BUCKET_LABELS = ['<15s', '15–30s', '30–45s', '45–60s', '60–90s', '90–120s', '>120s'];

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const f = parseFilters(searchParams);
    const w = whereSql(f.clauses);
    const a = andSql(f.clauses);
    const params = f.params;

    // A WHERE that respects date + work_code but IGNORES the platform filter —
    // used by the "all work codes" modal so its own IA/EZ toggle is always
    // meaningful regardless of the global platform selection.
    const npClauses = [];
    const npParams = [];
    if (f.from && f.to) {
      npParams.push(f.from);
      npClauses.push(`${IST_DAY} >= $${npParams.length}`);
      npParams.push(f.to);
      npClauses.push(`${IST_DAY} <= $${npParams.length}`);
    }
    if (f.workCode) {
      npParams.push(f.workCode);
      npClauses.push(`r.work_code = $${npParams.length}`);
    }
    const npWhere = npClauses.length ? `WHERE ${npClauses.join(' AND ')}` : '';

    const [
      totals,
      timing,
      perDay,
      perHour,
      platformDist,
      workCodes,
      workCodesAll,
      allWorkCodes,
      histogram,
      decisions,
      sections,
      photoStats,
      bounds,
    ] = await Promise.all([
      // Headline totals
      query(
        `
        SELECT
          COUNT(*)::int                       AS total_runs,
          COUNT(DISTINCT r.job_id)::int       AS unique_jobs,
          COUNT(*) FILTER (
            WHERE EXISTS (SELECT 1 FROM inspection_feedback f WHERE f.result_id = r.result_id)
          )::int                              AS reviewed_runs,
          COALESCE(SUM(CASE WHEN jsonb_typeof(r.photo_descriptions) = 'array'
                            THEN jsonb_array_length(r.photo_descriptions) ELSE 0 END), 0)::int AS total_photos,
          COALESCE(SUM(CASE WHEN jsonb_typeof(r.answers) = 'array'
                            THEN jsonb_array_length(r.answers) ELSE 0 END), 0)::int            AS total_questions,
          MIN(r.created_at)                   AS first_run,
          MAX(r.created_at)                   AS last_run
        FROM inspection_results r
        ${w}
      `,
        params
      ),

      // Latency stats: total plus the image-referencing and Qwen answering stages
      query(
        `
        SELECT
          ROUND(AVG(r.processing_time_sec)::numeric, 1)                                          AS avg_total,
          ROUND((PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY r.processing_time_sec))::numeric, 1) AS median_total,
          ROUND((PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY r.processing_time_sec))::numeric, 1) AS p90_total,
          ROUND(MIN(r.processing_time_sec)::numeric, 1)                                          AS min_total,
          ROUND(MAX(r.processing_time_sec)::numeric, 1)                                          AS max_total,
          ROUND(AVG(r.image_description_time_sec)::numeric, 1)                                   AS avg_image,
          ROUND(AVG(r.qwen_time_sec)::numeric, 1)                                                AS avg_qwen
        FROM inspection_results r
        WHERE r.processing_time_sec IS NOT NULL ${a}
      `,
        params
      ),

      // Per IST calendar day: volume by platform + stage latencies
      query(
        `
        SELECT
          TO_CHAR(${IST_DAY}, 'YYYY-MM-DD') AS day,
          COUNT(*)::int AS runs,
          COUNT(*) FILTER (WHERE r.platform = 'IA')::int AS ia,
          COUNT(*) FILTER (WHERE r.platform = 'EZ')::int AS ez,
          COUNT(*) FILTER (WHERE r.platform IS NULL OR r.platform NOT IN ('IA','EZ'))::int AS unknown,
          ROUND(AVG(r.processing_time_sec)::numeric, 1)        AS avg_total,
          ROUND(AVG(r.image_description_time_sec)::numeric, 1) AS avg_image,
          ROUND(AVG(r.qwen_time_sec)::numeric, 1)              AS avg_qwen,
          COALESCE(SUM(CASE WHEN jsonb_typeof(r.photo_descriptions) = 'array'
                            THEN jsonb_array_length(r.photo_descriptions) ELSE 0 END), 0)::int AS photos,
          COALESCE(SUM(CASE WHEN jsonb_typeof(r.answers) = 'array'
                            THEN jsonb_array_length(r.answers) ELSE 0 END), 0)::int            AS questions
        FROM inspection_results r
        ${w}
        GROUP BY 1
        ORDER BY 1
      `,
        params
      ),

      // Activity profile by IST hour of day
      query(
        `
        SELECT
          EXTRACT(HOUR FROM r.created_at AT TIME ZONE 'Asia/Kolkata')::int AS hour,
          COUNT(*)::int AS runs
        FROM inspection_results r
        ${w}
        GROUP BY 1
        ORDER BY 1
      `,
        params
      ),

      // Platform split (NULL/'' grouped as Unknown — known upstream bug)
      query(
        `
        SELECT ${PLATFORM_NORM} AS platform, COUNT(*)::int AS count
        FROM inspection_results r
        ${w}
        GROUP BY 1
        ORDER BY 2 DESC
      `,
        params
      ),

      // Work-code leaderboard (form types) — full list; the chart shows the
      // top slice, the "all work codes" table shows every row.
      query(
        `
        SELECT
          COALESCE(NULLIF(r.work_code, ''), 'Unknown') AS work_code,
          COUNT(*)::int AS count,
          COUNT(*) FILTER (WHERE r.platform = 'IA')::int AS ia,
          COUNT(*) FILTER (WHERE r.platform = 'EZ')::int AS ez,
          ROUND(AVG(r.processing_time_sec)::numeric, 1) AS avg_total
        FROM inspection_results r
        ${w}
        GROUP BY 1
        ORDER BY 2 DESC
      `,
        params
      ),

      // Same leaderboard for the modal, but ignoring the platform filter so the
      // modal's own IA/EZ toggle always has data to switch between.
      query(
        `
        SELECT
          COALESCE(NULLIF(r.work_code, ''), 'Unknown') AS work_code,
          COUNT(*)::int AS count,
          COUNT(*) FILTER (WHERE r.platform = 'IA')::int AS ia,
          COUNT(*) FILTER (WHERE r.platform = 'EZ')::int AS ez
        FROM inspection_results r
        ${npWhere}
        GROUP BY 1
        ORDER BY 2 DESC
      `,
        npParams
      ),

      // All work codes (unfiltered) for the filter dropdown
      query(`
        SELECT DISTINCT r.work_code
        FROM inspection_results r
        WHERE r.work_code IS NOT NULL AND r.work_code <> ''
        ORDER BY 1
      `),

      // Total-time distribution buckets
      query(
        `
        SELECT
          WIDTH_BUCKET(r.processing_time_sec, ARRAY[${TIME_BUCKETS.join(',')}]::float8[]) AS bucket,
          COUNT(*)::int AS count
        FROM inspection_results r
        WHERE r.processing_time_sec IS NOT NULL ${a}
        GROUP BY 1
        ORDER BY 1
      `,
        params
      ),

      // Review decisions (latest feedback per run)
      query(
        `
        WITH fb AS (${LATEST_FB})
        SELECT elem->>'decision' AS decision, COUNT(*)::int AS count
        FROM inspection_results r
        JOIN fb ON fb.result_id = r.result_id,
        jsonb_array_elements(fb.body) elem
        ${w}
        GROUP BY 1
        ORDER BY 2 DESC
      `,
        params
      ),

      // Per-section decision breakdown → per-section accuracy
      query(
        `
        WITH fb AS (${LATEST_FB})
        SELECT
          COALESCE(NULLIF(elem->>'section', ''), 'Unknown') AS section,
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE elem->>'decision' = 'matched')::int AS matched,
          COUNT(*) FILTER (WHERE elem->>'decision' = 'accept')::int  AS accepted,
          COUNT(*) FILTER (WHERE elem->>'decision' = 'reject')::int  AS rejected
        FROM inspection_results r
        JOIN fb ON fb.result_id = r.result_id,
        jsonb_array_elements(fb.body) elem
        ${w}
        GROUP BY 1
        ORDER BY 2 DESC
        LIMIT 14
      `,
        params
      ),

      // Photo-description stats from inside the JSONB arrays
      query(
        `
        SELECT
          COUNT(*)::int AS described,
          ROUND(AVG((elem->>'time_s')::numeric), 2) AS avg_time,
          ROUND(MAX((elem->>'time_s')::numeric), 2) AS max_time,
          COUNT(*) FILTER (WHERE elem->>'status' IS DISTINCT FROM 'success')::int AS failed
        FROM inspection_results r,
        jsonb_array_elements(r.photo_descriptions) elem
        WHERE jsonb_typeof(r.photo_descriptions) = 'array' ${a}
      `,
        params
      ),

      // Full available date range (unfiltered) — for the custom picker bounds
      query(`
        SELECT
          TO_CHAR(MIN(${IST_DAY}), 'YYYY-MM-DD') AS min_day,
          TO_CHAR(MAX(${IST_DAY}), 'YYYY-MM-DD') AS max_day
        FROM inspection_results r
      `),
    ]);

    const t = totals.rows[0];
    const ti = timing.rows[0];

    // Fill the hour axis 0–23 so the chart doesn't skip quiet hours.
    const hourMap = new Map(perHour.rows.map((r) => [r.hour, r.runs]));
    const byHour = Array.from({ length: 24 }, (_, h) => ({
      hour: `${String(h).padStart(2, '0')}:00`,
      runs: hourMap.get(h) || 0,
    }));

    const bucketMap = new Map(histogram.rows.map((r) => [r.bucket, r.count]));
    const timeHistogram = BUCKET_LABELS.map((label, i) => ({
      label,
      count: bucketMap.get(i) || 0,
    }));

    const decisionRows = decisions.rows;
    const matched = decisionRows.find((d) => d.decision === 'matched')?.count || 0;
    const accepted = decisionRows.find((d) => d.decision === 'accept')?.count || 0;
    const rejected = decisionRows.find((d) => d.decision === 'reject')?.count || 0;
    const totalReviewed = decisionRows.reduce((s, d) => s + d.count, 0);
    const aiAccuracy = totalReviewed > 0 ? ((matched + accepted) / totalReviewed) * 100 : null;

    const sectionRows = sections.rows.map((s) => ({
      ...s,
      accuracy: s.total > 0 ? Math.round(((s.matched + s.accepted) / s.total) * 1000) / 10 : null,
    }));

    return NextResponse.json({
      range: { from: f.from, to: f.to },
      filters: { platform: f.platform || null, workCode: f.workCode || null },
      dateBounds: { min: bounds.rows[0].min_day, max: bounds.rows[0].max_day },
      totals: {
        totalRuns: t.total_runs,
        uniqueJobs: t.unique_jobs,
        reviewedRuns: t.reviewed_runs,
        totalPhotos: t.total_photos,
        totalQuestions: t.total_questions,
        firstRun: t.first_run,
        lastRun: t.last_run,
      },
      timing: {
        avg: numOrNull(ti.avg_total),
        median: numOrNull(ti.median_total),
        p90: numOrNull(ti.p90_total),
        min: numOrNull(ti.min_total),
        max: numOrNull(ti.max_total),
        avgImage: numOrNull(ti.avg_image),
        avgQwen: numOrNull(ti.avg_qwen),
      },
      accuracy: { totalQuestions: totalReviewed, matched, accepted, rejected, aiAccuracy },
      perDay: perDay.rows,
      byHour,
      platformDist: platformDist.rows,
      workCodes: workCodes.rows,
      workCodesAll: workCodesAll.rows,
      allWorkCodes: allWorkCodes.rows.map((r) => r.work_code),
      timeHistogram,
      decisions: decisionRows,
      sections: sectionRows,
      photoStats: {
        described: photoStats.rows[0].described,
        avgTime: numOrNull(photoStats.rows[0].avg_time),
        maxTime: numOrNull(photoStats.rows[0].max_time),
        failed: photoStats.rows[0].failed,
      },
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('metrics error:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

function numOrNull(v) {
  return v === null || v === undefined ? null : Number(v);
}
