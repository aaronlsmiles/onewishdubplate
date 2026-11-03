// Test helper (not a test; never imported by src/pages or the middleware): a D1-shaped wrapper over node:sqlite, so
// the room's SQL runs against real SQLite in Vitest, with every migration in migrations/ applied in order.
// tools/fake-cf.ts imports it under plain Node (strip-only), so no parameter properties, enums or namespaces here.
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { D1Like, D1Result, D1Stmt } from '../d1.ts';

const MIGRATIONS = new URL('../../../../migrations/', import.meta.url);

export function migrate(db: DatabaseSync): void {
  for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8'));
}

class Stmt implements D1Stmt {
  readonly db: DatabaseSync;
  readonly sql: string;
  readonly args: unknown[];
  constructor(db: DatabaseSync, sql: string, args: unknown[] = []) {
    this.db = db;
    this.sql = sql;
    this.args = args;
  }
  bind(...values: unknown[]): D1Stmt {
    return new Stmt(this.db, this.sql, values);
  }
  async first<T>(): Promise<T | null> {
    const r = this.db.prepare(this.sql).get(...(this.args as never[]));
    return r ? ({ ...r } as T) : null;
  }
  async all<T>(): Promise<D1Result<T>> {
    return { results: this.db.prepare(this.sql).all(...(this.args as never[])).map((r) => ({ ...r }) as T) };
  }
  async run(): Promise<D1Result> {
    return this.exec();
  }
  /** One statement, synchronously: rows if it returns any columns, else the change count. */
  exec(): D1Result {
    const st = this.db.prepare(this.sql);
    if (st.columns().length > 0) return { results: st.all(...(this.args as never[])).map((r) => ({ ...r })) };
    return { results: [], meta: { changes: Number(st.run(...(this.args as never[])).changes) } };
  }
}

/** A fresh in-memory database with the migrations applied. raw is the node:sqlite handle, for seeding and asserts. */
export function fakeD1(): D1Like & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON;');
  migrate(raw);
  return {
    raw,
    prepare: (sql: string) => new Stmt(raw, sql),
    // D1's batch is one transaction; so is this. It runs without an await inside, which makes it atomic here.
    async batch(statements: D1Stmt[]): Promise<D1Result[]> {
      raw.exec('BEGIN');
      try {
        const out = statements.map((s) => (s as Stmt).exec());
        raw.exec('COMMIT');
        return out;
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      }
    },
  };
}
