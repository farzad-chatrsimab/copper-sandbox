import { describe, expect, it } from 'vitest';
import { emptyBench, firstCircuit } from '../../../src/circuits/starters';
import { SCENARIOS } from '../../../src/content/scenarios';
import { layNote, noteScale, wrap } from '../../../src/ui/bench/render';

/** How far down the text of a note reaches, as drawn at this zoom. */
const bottom = (lines: string[], scale: number): number => 8 + (lines.length * 7 - 2) * scale;

describe('notes', () => {
  it('breaks its text between words', () => {
    expect(wrap('one two three', 7 * 4)).toEqual(['one two', 'three']);
    // A word that is too long gets a line of its own.
    expect(wrap('a incomprehensible b', 5 * 4)).toEqual(['a', 'incomprehensible', 'b']);
    expect(wrap('one\ntwo', 100)).toEqual(['one', 'two']);
  });

  it('gets smaller before any of its text is cut off', () => {
    const text = 'word '.repeat(30).trim();
    const roomy = layNote({ w: 24, h: 10, text }, 24);
    expect(roomy.scale).toBe(noteScale(24));
    const tight = layNote({ w: 14, h: 2, text }, 24);
    expect(tight.scale).toBe(1);
    expect(bottom(tight.lines, 1)).toBeLessThanOrEqual(2 * 24 - 6);
    // Nothing helps a whole letter on a stamp, but it must not go on for ever.
    expect(layNote({ w: 2, h: 2, text }, 24).scale).toBe(1);
  });

  it('has room for what the ready-made circuits say', () => {
    const made = [firstCircuit(), emptyBench(), ...SCENARIOS.map((s) => s.circuit())].flatMap((c) =>
      c.notes.map((n) => ({ from: c.name, n })),
    );
    expect(made.length).toBeGreaterThan(2);
    const cramped = made.flatMap(({ from, n }) =>
      [12, 14, 16, 20, 24, 32, 40, 48]
        .filter((zoom) => {
          const { scale, lines } = layNote(n, zoom);
          return scale < noteScale(zoom) || bottom(lines, scale) > n.h * zoom - 6;
        })
        .map((zoom) => `${from}, at ${zoom} px: ${n.text}`),
    );
    expect(cramped).toEqual([]);
  });
});
