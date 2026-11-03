/** The slice of Cloudflare's D1 API the room uses. The Worker's DB binding satisfies it, and so does
 *  src/lib/room/testing/fake-d1.ts (node:sqlite) in unit tests. */
export interface D1Result<T = Record<string, unknown>> {
  /** Rows the statement returned (a SELECT, or a write with RETURNING); empty otherwise. */
  results?: T[];
  meta?: { changes?: number };
}
export interface D1Stmt {
  bind(...values: unknown[]): D1Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Like {
  prepare(sql: string): D1Stmt;
  /** Runs the statements in order as one transaction: if one throws, none of them take effect. */
  batch(statements: D1Stmt[]): Promise<D1Result[]>;
}
