// The tab's behaviour: click and keys select a wish, and the markup follows the page's selection.
// The page owns the selection (src/islands/select.ts); this file only asks for changes and reflects them.
import { keyAction, moveFocus } from '../lib/keys';
import type { NavGraph, Orientation } from '../lib/keys';
import { originOfClick } from '../lib/scroll';
import { onSelected, requestSelect } from './select';

const root = document.querySelector<HTMLElement>('[data-tab]');
if (root) {
  const svgs = [...root.querySelectorAll<SVGSVGElement>('svg.tab-svg')];

  // The key map needs only the tree, which the markup carries: rebuild the neighbours from the data attributes.
  const layoutOf = (svg: SVGSVGElement): NavGraph => {
    const nodes = [...svg.querySelectorAll<SVGGElement>('[data-node]')].map((g) => ({
      id: g.dataset.node!, prev: g.dataset.prev ?? null, next: g.dataset.next ?? null, up: g.dataset.up ?? null, down: g.dataset.down ?? null,
    }));
    return { nodes, trunkFirst: svg.dataset.first!, trunkLast: svg.dataset.last! };
  };

  const nodeIn = (svg: SVGSVGElement, id: string) => svg.querySelector<SVGGElement>(`[data-node="${id}"]`);

  for (const svg of svgs) {
    const orientation = svg.dataset.orientation as Orientation;
    const layout = layoutOf(svg);
    svg.addEventListener('click', (e) => {
      const g = (e.target as Element).closest<SVGGElement>('[data-node]');
      if (g) requestSelect(g.dataset.node!, originOfClick(e));
    });
    svg.addEventListener('keydown', (e) => {
      const g = (e.target as Element).closest<SVGGElement>('[data-node]');
      if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
      const action = keyAction(orientation, e.key);
      if (!action) return;
      e.preventDefault();
      if (action === 'select') {
        requestSelect(g.dataset.node!, 'key');
        return;
      }
      const to = moveFocus(layout, g.dataset.node!, action);
      if (!to) return;
      for (const n of svg.querySelectorAll<SVGGElement>('[data-node]')) n.tabIndex = n.dataset.node === to ? 0 : -1;
      nodeIn(svg, to)?.focus();
    });
  }

  /** In the sticky pane the drawing scrolls inside itself when it is taller than the room left under the heading (and the plain-words note): keep the selected wish in view there. */
  const draw = root.querySelector<HTMLElement>('[data-tab-draw]') ?? root;
  // The same for a row tab too long for its card, which scrolls sideways.
  const keepInView = (id: string) => {
    const tall = draw.scrollHeight > draw.clientHeight + 1, wide = draw.scrollWidth > draw.clientWidth + 1;
    if (!tall && !wide) return;
    const svg = svgs.find((s) => getComputedStyle(s).display !== 'none');
    const g = svg && nodeIn(svg, id);
    if (!g) return;
    const pane = draw.getBoundingClientRect(), box = g.getBoundingClientRect(), pad = 12;
    if (tall && box.top < pane.top + pad) draw.scrollTop -= pane.top + pad - box.top;
    else if (tall && box.bottom > pane.bottom - pad) draw.scrollTop += box.bottom - (pane.bottom - pad);
    if (wide && box.left < pane.left + pad) draw.scrollLeft -= pane.left + pad - box.left;
    else if (wide && box.right > pane.right - pad) draw.scrollLeft += box.right - (pane.right - pad);
  };

  // The room's row tab is long, with the visitors' lane at its bottom right: open it so the lane's first wishes are in view. Only what is out of view moves
  // (sideways, the first wish lands 40% across, so the lane after it shows too; down, its foot reaches the pane's). The selected wish is then kept in view
  // (onSelected below runs keepInView, which moves as little as it must), so the opening shows as much of the lane as the selected wish allows.
  const firstVisitor = root.hasAttribute('data-room') ? svgs.find((s) => getComputedStyle(s).display !== 'none')?.querySelector<SVGGElement>('[data-node^="v"]') : null;
  if (firstVisitor) {
    const pane = draw.getBoundingClientRect(), box = firstVisitor.getBoundingClientRect(), pad = 12;
    if (box.right > pane.right - pad) draw.scrollLeft += box.left - pane.left - pane.width * 0.4;
    if (box.bottom > pane.bottom - pad) draw.scrollTop += box.bottom - (pane.bottom - pad);
  }

  onSelected((id) => {
    keepInView(id);
    for (const svg of svgs) {
      for (const g of svg.querySelectorAll<SVGGElement>('[data-node]')) {
        const on = g.dataset.node === id;
        g.setAttribute('aria-pressed', String(on));
        g.tabIndex = on ? 0 : -1;
      }
      for (const p of svg.querySelectorAll<SVGPathElement>('path.price')) p.classList.toggle('is-own', p.dataset.priceOf === id);
    }
  });

  // The player says a price has taken hold: that wish's lines flash once. The class comes off on a timer (the animation's length), not on
  // `animationend`, which never fires under reduced motion; one timer per line, so nothing piles up.
  const FLASH_MS = 640;
  const timers = new WeakMap<SVGPathElement, number>();
  document.addEventListener('owd:price-taken', (e) => {
    const id = (e as CustomEvent<{ node: string }>).detail.node;
    for (const p of root.querySelectorAll<SVGPathElement>(`path.price[data-price-of="${id}"]`)) {
      window.clearTimeout(timers.get(p));
      p.classList.remove('is-flash');
      void p.getBoundingClientRect();
      p.classList.add('is-flash');
      timers.set(p, window.setTimeout(() => p.classList.remove('is-flash'), FLASH_MS));
    }
  });
}
