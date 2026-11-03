import { World } from '@owd/engine/schema';
import raw from '../../public/world/world.json';

/** The exported world (`engine export`), validated against the engine's own schema. The page renders from this alone. */
export const world: World = World.parse(raw);
