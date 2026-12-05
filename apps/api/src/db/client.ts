import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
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
    // when the database can't be reached, a request fails after 10 s instead of waiting forever
    connectionTimeoutMillis: 10_000,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: process.env.DATABASE_SSL_STRICT !== 'false' } : undefined,
  });
  // When the database restarts it closes idle connections and the pool emits 'error'. With no listener Node
  // exits (seen in a restart test: the whole API went down); with one, the pool just opens new connections.
  pool.on('error', (err) => console.error(`[db] lost an idle connection: ${err.message}`));
  const tx: Db['tx'] = async (fn) => {
    const client = await pool.connect();
    let dead = false;
    try {
      await client.query('BEGIN');
      const inner = wrap(client, 'postgres', (f) => f(inner), async () => {});
      const out = await fn(inner);
      await client.query('COMMIT');
      return out;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => { dead = true; });
      throw err;
    } finally {
      client.release(dead); // a connection that can't even roll back is thrown away, not reused
    }
  };
  return wrap(pool, 'postgres', tx, () => pool.end());
};

/**
 * Dev only. On Windows `tsx watch` restarts the API by killing it, so PGlite never closes and its folder
 * can be left in a state it won't reopen (it aborts, and a second instance in the same process can't start).
 * So a throwaway child process tries the folder first; only when it reports DAMAGED is the folder moved
 * aside (kept, never deleted) for a fresh one the dev seed fills again. Production uses DATABASE_URL.
 */
const rescueDevFolder = (dir: string) => {
  if (process.env.NODE_ENV === 'production' || !existsSync(dir)) return;
  const probe = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { PGlite } from '@electric-sql/pglite';
    const l = new PGlite(${JSON.stringify(dir)});
    try { await l.waitReady; await l.close(); console.log('OK'); } catch { console.log('DAMAGED'); }
    process.exit(0);`], { encoding: 'utf8', timeout: 60_000 });
  if (!probe.stdout?.includes('DAMAGED')) return; // fine, or the probe itself couldn't run: leave the data alone
  const aside = `${dir}-damaged-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  renameSync(dir, aside);
  console.warn(`[db] ${dir} could not be opened (left half-written by a hard restart); moved it to ${aside} and started a fresh dev database`);
};

const alive = (pid: number) => {
  try { process.kill(pid, 0); return true; } catch (err) { return (err as NodeJS.ErrnoException).code === 'EPERM'; }
};

/**
 * Dev only: one process at a time opens the PGlite folder. On Windows `tsx watch` starts the new API before
 * the old one has exited; two PGlite instances on one folder is what damages it. The new process waits
 * (up to 20 s) for the old one to let go. The lock is `<dir>.lock` holding the owner's pid.
 */
const lockDevFolder = async (dir: string) => {
  const file = `${dir}.lock`;
  for (let n = 0; n < 100; n++) {
    try {
      writeFileSync(file, String(process.pid), { flag: 'wx' });
      break;
    } catch {
      const owner = Number(readFileSync(file, 'utf8').trim());
      if (!owner || owner === process.pid || !alive(owner)) { rmSync(file, { force: true }); continue; } // left by a dead process
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  const release = () => {
    try { if (Number(readFileSync(file, 'utf8').trim()) === process.pid) rmSync(file, { force: true }); } catch { /* already gone */ }
  };
  process.once('exit', release);
  return release;
};

const openPglite = async (dir?: string): Promise<Db> => {
  const { PGlite } = await import('@electric-sql/pglite');
  let release = () => {};
  if (dir) {
    if (process.env.NODE_ENV !== 'production') release = await lockDevFolder(dir);
    rescueDevFolder(dir);
    mkdirSync(dir, { recursive: true });
  }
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
  return wrap(typed(lite as unknown as Queryable), 'pglite', tx, async () => { await lite.close(); release(); });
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
