import pg from 'pg';
import { env } from './env.js';

let pool: pg.Pool | undefined;

/** One small pool per (serverless) instance. Neon's pooled URL handles fan-out. */
export function db(): pg.Pool {
  if (!pool) {
    pool = new pg.Pool({
      connectionString: env().DATABASE_URL,
      // Local PGlite shares one session across connections, so it needs DB_POOL_MAX=1.
      max: Number(process.env.DB_POOL_MAX ?? 5),
      idleTimeoutMillis: 10_000,
      ssl: env().DATABASE_URL.includes('localhost') ? undefined : { rejectUnauthorized: true },
    });
  }
  return pool;
}

/** Run fn inside a transaction; rolls back on any throw. */
export async function tx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
