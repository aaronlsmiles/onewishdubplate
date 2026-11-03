/// <reference types="astro/client" />
// Remove this declaration if @cloudflare/workers-types is ever added: it would clash with that package's own.
declare module 'cloudflare:workers' {
  /** The Worker's bindings and vars, typed where they are read (src/lib/room/runtime.ts). */
  export const env: Record<string, unknown>;
}
declare namespace App {
  interface Locals {
    /** Set by src/middleware.ts on every room route that passes the gate. */
    room?: import('./lib/room/gate').Viewer;
  }
}
