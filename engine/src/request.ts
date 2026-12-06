/**
 * The arbiter request for a wish on a branch, pure (no node:*, no process): the CLI and the room's
 * Worker both build it here, so the two ask the arbiter the same way.
 */
import { standingGrants } from "./apply.ts";
import type { ArbiterFrame, ArbiterRequest } from "./arbiter.ts";
import { head } from "./graph.ts";
import { GENESIS_FRAME_LINE } from "./laws.ts";
import { ledger } from "./ledger.ts";
import type { Wish, WitnessMode, World } from "./schema.ts";

export interface FrameLineOptions {
  /**
   * The node whose billed last frame the image is, when it is not the branch head's. The room shows
   * every visitor wish n010's frame (call 73), while its lane head moves on, so the caption names
   * the node the picture really comes from.
   */
  imageFrom?: string;
  /** The genesis frame in words, in place of GENESIS_FRAME_LINE, for a caller asking about a different first frame. */
  genesisLine?: string;
}

/**
 * The Frame line: the frame a wish on `branch` starts from (for a fork's first wish the head is its
 * from_node). With an image (sub-plan B3) it is the image's caption: the genesis scene for the root;
 * after that only where the frame comes from (a node's billed clip), with no genesis words, wish or
 * grant text, and an instruction to draw from the image. Text only (seeds run), it is the genesis
 * scene and, after the first wish, the head's billed clip told by its grant and then its price.
 */
export function frameLine(world: World, branch: string, image: boolean, opts: FrameLineOptions = {}): string {
  const h = head(world, branch);
  const genesis = opts.genesisLine ?? GENESIS_FRAME_LINE;
  if (image) {
    if (h === null && opts.imageFrom === undefined) return `${genesis} The image is this frame.`;
    return `The image is the frame this wish starts from: the last frame of ${opts.imageFrom ?? h?.id}'s billed clip. Draw from the image, not from any text here.`;
  }
  if (h === null) return genesis;
  return `${genesis} The frame starts where ${h.id}'s billed clip ended: ${h.arbiter.grant.text} Then: ${h.arbiter.price.text}`;
}

/** The request for a wish on `branch`: its standing grants and ledger, the Frame line, and the image if there is one. */
export function arbiterRequest(
  world: World,
  branch: string,
  wish: Wish,
  mode: WitnessMode,
  frame?: ArbiterFrame,
  opts: FrameLineOptions = {},
): ArbiterRequest {
  const line = frameLine(world, branch, frame !== undefined, opts);
  const req = { wish, mode, standing: standingGrants(world, branch), frameLine: line, totals: ledger(world, branch) };
  return frame === undefined ? req : { ...req, frame };
}
