// Test helper (not a test; never imported by src/pages): the canonical world as it stood before any visitor wish was
// promoted into it (`engine witness`). A room test that builds its own promotion, or that needs n010 to be the only wish
// a lane opens at, starts from this, so it still proves what it was written to prove after real promotions land.
import type { World } from '@owd/engine/schema';

/** The world without its promoted wishes (canonical nodes whose source is "visitor") and the branches they leave empty.
 *  On the world of 3 Nov 2026 this is, byte for byte, the 10-wish world before n011 was promoted onto "Room" (b4). */
export function beforePromotions(world: World): World {
  const nodes = world.nodes.filter((n) => n.source !== 'visitor');
  const used = new Set(nodes.map((n) => n.branch));
  return { ...world, nodes, branches: world.branches.filter((b) => b.from_node === null || used.has(b.id)) };
}
