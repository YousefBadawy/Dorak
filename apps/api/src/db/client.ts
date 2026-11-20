import { mkdirSync } from 'node:fs';
import { MIGRATIONS } from './schema';

/**
 * One small interface over two Postgres engines:
 *  - production: a real PostgreSQL server through `pg` (DATABASE_URL)
 *  - development and tests: PGlite, the same Postgres compiled to WASM, in a folder or in memory
 * The SQL is identical, so what passes the tests runs the same in production.
 */
export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  tx<T>(fn: (q: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  kind: 'postgres' | 'pglite';
}

type Raw = { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }> };

const wrap = (raw: Raw, kind: Db['kind'], tx: Db['tx'], close: () => Promise<void>): Db => {
  const query = async <T>(sql: string, params: unknown[] = []) => (await raw.query(sql, params)).rows as T[];
  return {
    kind,
    query,
    one: async <T>(sql: string, params: unknown[] = []) => (await query<T>(sql, params))[0],
    tx,
    close,
  };
};

const openPostgres = async (url: string): Promise<Db> => {
  const pg = (await import('pg')).default;
  // Return BIGINT and NUMERIC as JS numbers (epoch ms and counts fit comfortably).
  pg.types.setTypeParser(20, (v: string) => Number(v));
  pg.types.setTypeParser(1700, (v: string) => Number(v));
  // DATE stays a 'YYYY-MM-DD' string: a clinic day is a calendar day, not a moment.
  pg.types.setTypeParser(1082, (v: string) => v);
  const pool = new pg.Pool({
    connectionString: url,
    max: Number(process.env.DATABASE_POOL ?? 10),
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: process.env.DATABASE_SSL_STRICT !== 'false' } : undefined,
  });
  const tx: Db['tx'] = async (fn) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const inner = wrap(client, 'postgres', (f) => f(inner), async () => {});
      const out = await fn(inner);
      await client.query('COMMIT');
      return out;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  };
  return wrap(pool, 'postgres', tx, () => pool.end());
};

const openPglite = async (dir?: string): Promise<Db> => {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir) mkdirSync(dir, { recursive: true });
  const lite = new PGlite(dir);
  await lite.waitReady;
  // Same value types as the pg driver above. PGlite 0.5 ignores constructor-level parsers, so they
  // go with every query.
  const parsers = { 20: (v: string) => Number(v), 1700: (v: string) => Number(v), 1082: (v: string) => v };
  type Queryable = { query: (sql: string, params?: unknown[], opts?: { parsers: typeof parsers }) => Promise<{ rows: unknown[] }> };
  const typed = (q: Queryable): Raw => ({ query: (sql, params) => q.query(sql, params, { parsers }) });
  // PGlite is a single connection: serialise transactions so they never interleave.
  let chain: Promise<unknown> = Promise.resolve();
  const tx: Db['tx'] = (fn) => {
    const run = chain.then(() =>
      lite.transaction(async (t) => {
        const inner = wrap(typed(t as unknown as Queryable), 'pglite', (f) => f(inner), async () => {});
        return fn(inner);
      }),
    );
    chain = run.catch(() => {});
    return run;
  };
  return wrap(typed(lite as unknown as Queryable), 'pglite', tx, () => lite.close());
};

/** DATABASE_URL=postgres://… for production; otherwise PGlite in PGLITE_DIR (or memory when empty). */
export const openDb = async (opts: { url?: string; dir?: string } = {}): Promise<Db> => {
  const db = opts.url ? await openPostgres(opts.url) : await openPglite(opts.dir);
  await migrate(db);
  return db;
};

export const migrate = async (db: Db) => {
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (id INT PRIMARY KEY, name TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const done = new Set((await db.query<{ id: number }>('SELECT id FROM schema_migrations')).map((r) => r.id));
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    await db.tx(async (q) => {
      for (const stmt of m.sql.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)) await q.query(stmt);
      await q.query('INSERT INTO schema_migrations (id, name) VALUES ($1, $2)', [m.id, m.name]);
    });
  }
};
