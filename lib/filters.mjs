// Shared request-filter parsing for the API routes.
//
// All rows live in `inspection_results r`. Timestamps are timestamptz; all
// day-level grouping/filtering happens on the IST calendar day, matching how
// the team reads the data.

export const IST_DAY = `(r.created_at AT TIME ZONE 'Asia/Kolkata')::date`;

// platform is 'IA' | 'EZ' | NULL | '' (the NULLs are a known upstream bug);
// everything not IA/EZ is grouped as 'Unknown'.
export const PLATFORM_NORM = `CASE WHEN r.platform IN ('IA','EZ') THEN r.platform ELSE 'Unknown' END`;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Reads from/to/platform/work_code from the query string and returns
 * { clauses, params } for a parameterized WHERE. Malformed values are ignored
 * rather than erroring, so a bad link degrades to a wider view.
 */
export function parseFilters(searchParams) {
  const clauses = [];
  const params = [];

  let from = searchParams.get('from');
  let to = searchParams.get('to');
  if (!DATE_RE.test(from || '')) from = null;
  if (!DATE_RE.test(to || '')) to = null;
  if (from && to) {
    params.push(from);
    clauses.push(`${IST_DAY} >= $${params.length}`);
    params.push(to);
    clauses.push(`${IST_DAY} <= $${params.length}`);
  }

  const platform = searchParams.get('platform');
  if (platform === 'IA' || platform === 'EZ') {
    params.push(platform);
    clauses.push(`r.platform = $${params.length}`);
  } else if (platform === 'unknown') {
    clauses.push(`(r.platform IS NULL OR r.platform NOT IN ('IA','EZ'))`);
  }

  const workCode = searchParams.get('work_code');
  if (workCode) {
    params.push(workCode);
    clauses.push(`r.work_code = $${params.length}`);
  }

  return { clauses, params, from, to, platform, workCode };
}

/** WHERE-string helpers over the parsed clauses. */
export function whereSql(clauses) {
  return clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
}
export function andSql(clauses) {
  return clauses.length ? `AND ${clauses.join(' AND ')}` : '';
}
