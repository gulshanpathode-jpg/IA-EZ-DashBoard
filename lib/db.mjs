import pg from 'pg';

// Reuse a single pool across hot-reloads in dev.
const globalForPg = globalThis;

/** @type {pg.Pool} */
let pool = globalForPg.__pgPool;

if (!pool) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set. Add it to .env');
  }
  pool = new pg.Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    // Neon requires SSL.
    ssl: { rejectUnauthorized: false },
  });
  globalForPg.__pgPool = pool;
}

export function query(text, params) {
  return pool.query(text, params);
}

export default pool;
