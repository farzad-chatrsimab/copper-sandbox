import { describe, expect, it } from 'vitest';
import { linksOf, parseLine, parseText, plain, tidy } from '../../../src/content/rich';

describe('the markup of lessons', () => {
  it('knows bold, stress, keys and links, and leaves the rest alone', () => {
    expect(parseLine('Press **Why?** or `P`, *now*: [the LED](led).')).toEqual([
      { kind: 'text', text: 'Press ' },
      { kind: 'strong', text: 'Why?' },
      { kind: 'text', text: ' or ' },
      { kind: 'code', text: 'P' },
      { kind: 'text', text: ', ' },
      { kind: 'em', text: 'now' },
      { kind: 'text', text: ': ' },
      { kind: 'link', text: 'the LED', to: 'led' },
      { kind: 'text', text: '.' },
    ]);
    expect(parseLine('2 * 3 < 4 [sic] <b>')).toEqual([{ kind: 'text', text: '2 * 3 < 4 [sic] <b>' }]);
    expect(parseLine('')).toEqual([]);
  });

  it('knows paragraphs, lists and sums', () => {
    const text = `
      One line
      and its end.

      - first
      - second, which
        is longer

      > I = U ÷ R
      > = 15 mA
    `;
    expect(parseText(text)).toEqual([
      { kind: 'p', line: [{ kind: 'text', text: 'One line and its end.' }] },
      {
        kind: 'list',
        items: [[{ kind: 'text', text: 'first' }], [{ kind: 'text', text: 'second, which is longer' }]],
      },
      {
        kind: 'sum',
        lines: [[{ kind: 'text', text: 'I = U ÷ R' }], [{ kind: 'text', text: '= 15\u00a0mA' }]],
      },
    ]);
  });

  it('gives the words alone, and where the links go', () => {
    const text = 'A **bold** [LED](led) and [a blinker](scenario:blinks), `I` *say*.';
    expect(plain(text)).toBe('A bold LED and a blinker, I say.');
    expect(linksOf(text)).toEqual(['led', 'scenario:blinks']);
  });

  it('keeps a number and its unit together', () => {
    expect(tidy('at 35 °C, 10 kΩ, 4.5 V and 47 nF')).toBe(
      'at 35\u00a0°C, 10\u00a0kΩ, 4.5\u00a0V and 47\u00a0nF',
    );
    expect(tidy('3 A and 2 Android phones, 5 stairs')).toBe('3\u00a0A and 2 Android phones, 5 stairs');
  });
});
