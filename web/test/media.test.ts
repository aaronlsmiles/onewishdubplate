import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import clips from '../src/data/clips.json';
import { LANE_NAMES, MEDIA_BASE, clipKey, clipUrl, finalClip, stillUrl, thumbUrl } from '../src/lib/media';
import { world } from '../src/lib/world';

const media = readFileSync(new URL('../../MEDIA.md', import.meta.url), 'utf8');
const rows = media.split('\n').filter((l) => l.startsWith('| `onewishdubplate/v1/clips/'));
const row = (key: string) => rows.find((l) => l.includes(`\`${key}\``));
const pub = (p: string) => new URL(`../public${p}`, import.meta.url);

describe('clipUrl', () => {
  it('points at the media host with the file name only', () => {
    expect(clipUrl('world/clips/n001-wished-final-0.mp4')).toBe(`${MEDIA_BASE}n001-wished-final-0.mp4`);
    expect(MEDIA_BASE).toBe('https://media.studionephele.com/onewishdubplate/v1/clips/');
  });
});

describe('the real world', () => {
  it('has a current-final row in MEDIA.md for every lane of every node', () => {
    for (const node of world.nodes) {
      for (const lane of LANE_NAMES) {
        const path = finalClip(node, lane).path;
        expect(clipUrl(path).startsWith(MEDIA_BASE)).toBe(true);
        const line = row(clipKey(path));
        expect(line, `${node.id} ${lane}`).toBeDefined();
        expect(line).toMatch(/\| final \| \d+ \| current \|$/);
      }
    }
  });

  it('keeps clips.json equal to the current finals of MEDIA.md', () => {
    const wanted = rows.filter((l) => / \| final \| \d+ \| current \|$/.test(l)).map((l) => l.split('|')[1]!.trim().replaceAll('`', ''));
    expect(clips.map((c) => c.key).sort()).toEqual(wanted.sort());
    for (const c of clips) expect(row(c.key)).toContain(c.sha256);
  });

  it('has a thumbnail and a poster for every node', () => {
    for (const node of world.nodes) {
      expect(existsSync(pub(thumbUrl(node.id))), `thumb ${node.id}`).toBe(true);
      for (const lane of LANE_NAMES) expect(existsSync(pub(stillUrl(node.id, lane))), `still ${node.id} ${lane}`).toBe(true);
    }
  });
});
