/** The slice of Cloudflare's D1 API the room uses. The Worker's DB binding satisfies it, and so does
 *  src/lib/room/testing/fake-d1.ts (node:sqlite) in unit tests. */
export interface D1Stmt {
  bind(...values: unknown[]): D1Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
export interface D1Like {
  prepare(sql: string): D1Stmt;
}
