// Test helper (not a test; never imported by src/pages or the middleware): a D1-shaped wrapper over node:sqlite, so
// the room's SQL runs against real SQLite in Vitest, with every migration in migrations/ applied in order.
// tools/fake-cf.ts imports it under plain Node (strip-only), so no parameter properties, enums or namespaces here.
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { D1Like, D1Stmt } from '../d1';

const MIGRATIONS = new URL('../../../../migrations/', import.meta.url);

export function migrate(db: DatabaseSync): void {
  for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8'));
}

class Stmt implements D1Stmt {
  private readonly db: DatabaseSync;
  private readonly sql: string;
  private readonly args: unknown[];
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
  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...(this.args as never[])).map((r) => ({ ...r }) as T) };
  }
  async run(): Promise<unknown> {
    return this.db.prepare(this.sql).run(...(this.args as never[]));
  }
}

/** A fresh in-memory database with the migrations applied. raw is the node:sqlite handle, for seeding and asserts. */
export function fakeD1(): D1Like & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON;');
  migrate(raw);
  return { raw, prepare: (sql: string) => new Stmt(raw, sql) };
}
