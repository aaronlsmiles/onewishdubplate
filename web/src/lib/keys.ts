export type Orientation = 'row' | 'column';
export type KeyAction = 'prev' | 'next' | 'down' | 'up' | 'first' | 'last' | 'select';

/** What the key map needs of the tab: each wish's neighbours and the trunk's ends. */
export interface NavGraph {
  nodes: { id: string; prev: string | null; next: string | null; up: string | null; down: string | null }[];
  trunkFirst: string;
  trunkLast: string;
}

/** The key's meaning in this orientation. The tab runs left to right in a row, top to bottom in a column. */
export function keyAction(orientation: Orientation, key: string): KeyAction | null {
  const row = orientation === 'row';
  switch (key) {
    case 'ArrowLeft': return row ? 'prev' : 'up';
    case 'ArrowRight': return row ? 'next' : 'down';
    case 'ArrowUp': return row ? 'up' : 'prev';
    case 'ArrowDown': return row ? 'down' : 'next';
    case 'Home': return 'first';
    case 'End': return 'last';
    case 'Enter':
    case ' ': return 'select';
    default: return null;
  }
}

/** Where focus goes from `id` for an action: a wish id, or null when the key does nothing there. */
export function moveFocus(graph: NavGraph, id: string, action: KeyAction): string | null {
  const here = graph.nodes.find((n) => n.id === id);
  if (!here) return null;
  switch (action) {
    case 'prev': return here.prev;
    case 'next': return here.next;
    case 'up': return here.up;
    case 'down': return here.down;
    case 'first': return graph.trunkFirst;
    case 'last': return graph.trunkLast;
    default: return null;
  }
}
