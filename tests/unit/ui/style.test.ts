import { describe, expect, it } from 'vitest';
import { ADVANCE, glyph, glyphOf, textBitmap, textWidth } from '../../../src/assets/font3x5';
import { ICONS, bitmapToPath } from '../../../src/assets/icons';
import {
  BAND,
  DEFAULT_THEME,
  SLOT,
  THEMES,
  THEME_IDS,
  contrastRatio,
  hexToRgb,
} from '../../../src/styles/palette';
import { cssVariables, VOLT_RAMP } from '../../../src/styles/tokens';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../../src/ui/state/settings-data';

describe('palette', () => {
  it('every theme has exactly 16 valid colours', () => {
    for (const id of THEME_IDS) {
      expect(THEMES[id].colors).toHaveLength(16);
      THEMES[id].colors.forEach((c) => expect(() => hexToRgb(c)).not.toThrow());
    }
  });

  it('defaults to the copper theme', () => {
    expect(DEFAULT_THEME).toBe('copper');
    expect(THEMES.copper.name).toBe('Copper');
  });

  it('keeps body text and the accent readable on panels in every theme (WCAG AA)', () => {
    for (const id of THEME_IDS) {
      const c = THEMES[id].colors;
      expect(contrastRatio(c[SLOT.BONE]!, c[SLOT.INK]!), id).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(c[SLOT.FOG]!, c[SLOT.INK]!), id).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c[SLOT.COPPER]!, c[SLOT.INK]!), id).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c[SLOT.AMBER]!, c[SLOT.INK]!), id).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the breadboard plastic and wires visible on the bench mat', () => {
    for (const id of THEME_IDS) {
      const c = THEMES[id].colors;
      expect(contrastRatio(c[SLOT.BONE]!, c[SLOT.MAT]!), id).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(c[SLOT.COPPER]!, c[SLOT.MAT]!), id).toBeGreaterThanOrEqual(3);
    }
  });

  it('gives the colour-coded slots distinct colours in the copper theme', () => {
    const c = THEMES.copper.colors;
    const bands = BAND.digits.map((slot) => c[slot]);
    expect(new Set(bands).size).toBe(10);
    expect(new Set(VOLT_RAMP.map((slot) => c[slot])).size).toBe(VOLT_RAMP.length);
  });

  it('exposes CSS variables for slots, UI roles and electrical colours', () => {
    const vars = cssVariables(THEMES.copper.colors);
    expect(vars['--c0']).toBe(THEMES.copper.colors[0]);
    expect(vars['--ui-text']).toBe(`var(--c${SLOT.BONE})`);
    expect(vars['--ui-panel-hi']).toBe(`var(--c${SLOT.SLATE})`);
    expect(vars['--ui-accent']).toBe(`var(--c${SLOT.COPPER})`);
    expect(vars['--sig-plus']).toBe(`var(--c${SLOT.BRICK})`);
    expect(vars['--sig-minus']).toBe(`var(--c${SLOT.SKY})`);
  });
});

describe('pixel assets', () => {
  it('icons are 12x12', () => {
    for (const [name, rows] of Object.entries(ICONS)) {
      expect(rows, name).toHaveLength(12);
      rows.forEach((r) => expect(r.length, name).toBe(12));
    }
  });

  it('turns bitmaps into run-length rectangles', () => {
    expect(bitmapToPath(['.##.', '#..#'])).toBe('M1 0h2v1h-2zM0 1h1v1h-1zM3 1h1v1h-1z');
  });

  it('renders the 3x5 font', () => {
    expect(glyph('a')).toEqual(glyph('A'));
    expect(textWidth('AB')).toBe(ADVANCE * 2 - 1);
    expect(textBitmap('1')).toEqual(['.#.', '##.', '.#.', '.#.', '###']);
  });

  it('draws wide glyphs and keeps the micro sign lower case', () => {
    expect(glyphOf('Ω').w).toBe(5);
    expect(textWidth('1Ω')).toBe(3 + 1 + 5);
    expect(textBitmap('Ω')).toEqual(['.###.', '#...#', '#...#', '.#.#.', '##.##']);
    expect(glyph('µ')).not.toEqual(glyph('?'));
    expect(textBitmap('4.7kΩ')[0]).toHaveLength(textWidth('4.7kΩ'));
  });
});

describe('settings', () => {
  it('falls back to defaults for junk', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('nope')).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid values and clamps volume', () => {
    const s = sanitizeSettings({
      sound: false,
      volume: 7,
      theme: 'amber',
      flow: 'electron',
      motion: 'x',
      voltageColors: 'yes',
    });
    expect(s.sound).toBe(false);
    expect(s.volume).toBe(1);
    expect(s.theme).toBe('amber');
    expect(s.flow).toBe('electron');
    expect(s.motion).toBe(DEFAULT_SETTINGS.motion);
    expect(s.voltageColors).toBe(DEFAULT_SETTINGS.voltageColors);
  });

  it('drops themes that do not exist', () => {
    expect(sanitizeSettings({ theme: 'classic' }).theme).toBe(DEFAULT_THEME);
  });
});
