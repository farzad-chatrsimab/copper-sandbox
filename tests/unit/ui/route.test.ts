import { describe, expect, it } from 'vitest';
import { href, parseHash } from '../../../src/ui/route';

describe('hash routing', () => {
  it('maps an empty hash to the start menu', () => {
    expect(parseHash('').name).toBe('menu');
    expect(parseHash('#').name).toBe('menu');
    expect(parseHash('#/').name).toBe('menu');
  });

  it('parses names, params and query strings', () => {
    const r = parseHash('#/guide/ohms-law');
    expect(r.name).toBe('guide');
    expect(r.params).toEqual(['ohms-law']);

    const s = parseHash('#/sandbox?build=abc%2Bdef&x=1');
    expect(s.name).toBe('sandbox');
    expect(s.query).toEqual({ build: 'abc+def', x: '1' });
  });

  it('tolerates missing slashes and bad encodings', () => {
    expect(parseHash('#sandbox').name).toBe('sandbox');
    expect(parseHash('#/guide/%E0%A4%A').params).toEqual(['%E0%A4%A']);
  });

  it('flags unknown routes, including object property names', () => {
    expect(parseHash('#/nowhere').name).toBe('notfound');
    expect(parseHash('#/constructor').name).toBe('notfound');
    expect(parseHash('#/toString').name).toBe('notfound');
  });

  it('builds hrefs that round-trip', () => {
    const h = href('sandbox', [], { new: 'first' });
    expect(h).toBe('#/sandbox?new=first');
    expect(parseHash(h).query.new).toBe('first');
    expect(href('guide', ['led'])).toBe('#/guide/led');
    expect(href('menu')).toBe('#/');
  });
});
