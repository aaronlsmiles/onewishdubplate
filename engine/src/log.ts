import { mkdirSync, openSync, writeSync, fsyncSync, closeSync } from "node:fs";
import { dirname } from "node:path";

/** Append one JSON line with a UTC `time` first, then fsync. */
export function appendJsonl(path: string, row: Record<string, unknown>): void {
  mkdirSync(dirname(path), { recursive: true });
  const fd = openSync(path, "a");
  try {
    writeSync(fd, JSON.stringify({ time: new Date().toISOString(), ...row }) + "\n");
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
