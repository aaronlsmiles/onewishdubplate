import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const LAWS_PATH = fileURLToPath(new URL("../../laws.md", import.meta.url));

export function loadLaws(path: string = LAWS_PATH): string {
  return readFileSync(path, "utf8");
}
