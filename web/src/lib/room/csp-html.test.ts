import { describe, expect, it } from 'vitest';
import { inlineContent } from './csp-html';

const page = (body: string, head = '') => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;

describe('inlineContent', () => {
  it('passes a page whose scripts and styles are linked files, and whose data blocks are JSON', () => {
    expect(inlineContent(page('<script type="application/json" id="d">{"a":"<b>"}</script><script type="module" src="/_astro/a.js"></script>', '<script src="/boot.js"></script><link rel="stylesheet" href="/_astro/a.css">'))).toEqual([]);
  });
  it.each([
    ['an inline script', '<script>alert(1)</script>'],
    ['an inline module', '<script type="module">import "/a.js"</script>'],
    ['a script from another host', '<script src="https://cdn.example/x.js"></script>'],
    ['a protocol-relative script', '<script src="//cdn.example/x.js"></script>'],
    ['a style element', '<style>p{color:red}</style>'],
    ['a style attribute', '<p style="color:red">x</p>'],
    ['an event handler', '<button onclick="go()">x</button>'],
    ['a javascript: link', '<a href="javascript:void(0)">x</a>'],
    ['a stylesheet from another host', '<link rel="stylesheet" href="https://fonts.example/a.css">'],
  ])('refuses %s', (_n, body) => {
    expect(inlineContent(page(body)).length).toBeGreaterThan(0);
  });
  it('does not mistake a word that starts with "on" or "style" in text for an attribute', () => {
    expect(inlineContent(page('<p>one style="x" onwards</p>'))).toEqual([]);
  });
});
