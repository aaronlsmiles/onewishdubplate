import type { Clip, Node } from '@owd/engine/schema';

/** The one place the media host is named. The clips are public and immutable (MEDIA.md, "R2 mirror"). */
export const MEDIA_BASE = 'https://media.studionephele.com/onewishdubplate/v1/clips/';
/** The prefix the same objects carry as R2 keys, as MEDIA.md's table lists them. */
export const MEDIA_KEY_PREFIX = 'onewishdubplate/v1/clips/';

export type LaneName = 'wished' | 'billed';
export const LANE_NAMES: readonly LaneName[] = ['wished', 'billed'];

const basename = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** The public URL of a clip, from the path the world records for it (world/clips/<name>.mp4). */
export function clipUrl(path: string): string {
  return MEDIA_BASE + basename(path);
}

/** The R2 key of a clip, as MEDIA.md lists it. */
export function clipKey(path: string): string {
  return MEDIA_KEY_PREFIX + basename(path);
}

/** A lane's current final: the only clip the page plays. */
export function finalClip(node: Node, lane: LaneName): Clip {
  const clip = node.lanes[lane].final;
  if (!clip) throw new Error(`${node.id} has no ${lane} final`);
  return clip;
}

/** 192x108 WebP of the node's billed last frame, shown at 96x54. */
export const thumbUrl = (nodeId: string): string => `/world/thumbs/${nodeId}.webp`;
/** 960-wide WebP of the first frame of the lane's final: the video poster. */
export const stillUrl = (nodeId: string, lane: LaneName): string => `/world/stills/${nodeId}-${lane}.webp`;
