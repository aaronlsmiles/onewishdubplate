// Where each stage writes the room's clips in the shared media bucket (security L3): production under
// onewishdubplate/room/, staging under onewishdubplate/room-staging/, so a staging takedown or cleanup can never touch
// production's drafts. The Worker reads its stage's prefix from the OWD_ROOM_PREFIX var; gen-wrangler writes it per stage
// and check-stage refuses anything else. No imports, so the stage tools (plain Node) can read it.

/** The var that names a Worker's prefix. */
export const PREFIX_VAR = 'OWD_ROOM_PREFIX';
export const ROOM_PREFIXES = { production: 'onewishdubplate/room/', staging: 'onewishdubplate/room-staging/' } as const;
export type RoomPrefix = (typeof ROOM_PREFIXES)[keyof typeof ROOM_PREFIXES];

/** The env's prefix when it is one of the two, else null: the room then stays closed and writes nothing. */
export function roomPrefixFrom(env: Record<string, unknown>): RoomPrefix | null {
  const v = env[PREFIX_VAR];
  return Object.values(ROOM_PREFIXES).find((p) => p === v) ?? null;
}

/** True for a key directly under one of the room's prefixes: the only keys the room turns into public URLs. */
export const isRoomKey = (key: string): boolean =>
  Object.values(ROOM_PREFIXES).some((p) => key.startsWith(p) && /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(key.slice(p.length)));
