/**
 * The Copper Sandbox palette.
 *
 * Every theme is exactly 16 colours in fixed *semantic slots*, in the spirit of classic
 * 8-bit home computers that had a fixed 16-colour hardware palette. Because the slots are
 * semantic (slot 11 is always "red: the + rail", slot 12 is always "blue: the − rail"...),
 * swapping a theme re-skins both the Svelte UI (CSS variables) and the canvas renderer
 * without touching any drawing code.
 *
 * The colour slots double as the resistor colour code (see {@link BAND}), so every theme
 * keeps a black, brown, red, orange, yellow, green, blue, violet, grey and white.
 *
 * This module is pure data + tiny helpers so the engine, renderer, UI and tests can share it.
 */

export const SLOT = {
  VOID: 0, // deepest background, black
  INK: 1, // panels
  SLATE: 2, // raised panels, inactive borders
  STEEL: 3, // muted lines, metal legs, grey
  FOG: 4, // secondary text, silver
  BONE: 5, // primary text, breadboard plastic, white
  MAT: 6, // the bench mat under everything
  GRID: 7, // bench grid lines, 0 V
  LIME: 8, // green: success, green LEDs
  AMBER: 9, // yellow: current, highlights, yellow LEDs, gold
  COPPER: 10, // copper: wires, pins, the accent colour, orange
  BRICK: 11, // red: the + rail, errors, red LEDs
  SKY: 12, // blue: the − rail, info, blue LEDs
  BROWN: 13, // brown: wood, resistor bands, cable
  VIOLET: 14, // violet: resistor bands, scope channels
  PATINA: 15, // verdigris teal: second accent, ceramic capacitors
} as const;

export type SlotName = keyof typeof SLOT;
export type ColorIndex = (typeof SLOT)[SlotName];

/** Exactly 16 `#rrggbb` strings, indexed by {@link SLOT}. */
export type Palette = readonly string[];

export type ThemeId = 'copper' | 'blueprint' | 'amber' | 'phosphor' | 'contrast';

export interface Theme {
  id: ThemeId;
  name: string;
  description: string;
  colors: Palette;
}

export const THEMES: Record<ThemeId, Theme> = {
  copper: {
    id: 'copper',
    name: 'Copper',
    description: 'The default: walnut panels, a verdigris cutting mat and copper everywhere.',
    colors: [
      '#120b09', // VOID
      '#211512', // INK
      '#3e2a21', // SLATE
      '#7a6457', // STEEL
      '#bba595', // FOG
      '#f7ecd7', // BONE
      '#0f2f2a', // MAT
      '#1d4e45', // GRID
      '#93d94e', // LIME
      '#ffc63f', // AMBER
      '#e8833f', // COPPER
      '#e8453c', // BRICK
      '#4ea6ee', // SKY
      '#8a4b26', // BROWN
      '#b462d4', // VIOLET
      '#4cd3b0', // PATINA
    ],
  },
  blueprint: {
    id: 'blueprint',
    name: 'Blueprint',
    description: 'Cool drafting-paper blues, like a schematic pinned to the wall.',
    colors: [
      '#071225',
      '#0d1f3c',
      '#1a3563',
      '#4a6aa0',
      '#9db6dc',
      '#f2f7ff',
      '#0f3266',
      '#2a5596',
      '#7ee08a',
      '#ffd75e',
      '#ff9f5a',
      '#ff5f6b',
      '#6cc4ff',
      '#b07a52',
      '#c79bff',
      '#5ee6d0',
    ],
  },
  amber: {
    id: 'amber',
    name: 'Amber Monitor',
    description: 'Warm monochrome, like an old amber terminal.',
    colors: [
      '#0b0702',
      '#1a1104',
      '#35230a',
      '#6e4a14',
      '#b98226',
      '#ffdc96',
      '#140d03',
      '#3a260b',
      '#ffc857',
      '#ffb000',
      '#e0922a',
      '#ff6b2c',
      '#ffd27a',
      '#8a5a18',
      '#f0a848',
      '#ffe6b3',
    ],
  },
  phosphor: {
    id: 'phosphor',
    name: 'Green Phosphor',
    description: 'Monochrome green, like a 1980s oscilloscope screen.',
    colors: [
      '#020a04',
      '#06160b',
      '#0e2e17',
      '#1f5c2f',
      '#4fa35f',
      '#c8ffc8',
      '#041309',
      '#0f3d1c',
      '#7dff8a',
      '#b6ff4d',
      '#5fd16e',
      '#e4ff5c',
      '#3dffb0',
      '#2f7a3a',
      '#9cff6b',
      '#48f5d0',
    ],
  },
  contrast: {
    id: 'contrast',
    name: 'High Contrast',
    description: 'Maximum contrast: pure black, pure white and bold signal colours.',
    colors: [
      '#000000',
      '#000000',
      '#1f1f1f',
      '#8a8a8a',
      '#d9d9d9',
      '#ffffff',
      '#001a14',
      '#1f4d40',
      '#00ff44',
      '#ffd400',
      '#ff8c00',
      '#ff2a2a',
      '#29b6ff',
      '#a0522d',
      '#ff4dff',
      '#00ffe1',
    ],
  },
};

export const THEME_IDS = Object.keys(THEMES) as ThemeId[];
export const DEFAULT_THEME: ThemeId = 'copper';

/**
 * The resistor colour code as palette slots: digits 0–9, then gold (±5 %) and silver (±10 %).
 * Gold shares yellow's slot; the renderer gives it a metallic shine so the two never look alike.
 */
export const BAND = {
  digits: [
    SLOT.VOID, // 0 black
    SLOT.BROWN, // 1 brown
    SLOT.BRICK, // 2 red
    SLOT.COPPER, // 3 orange
    SLOT.AMBER, // 4 yellow
    SLOT.LIME, // 5 green
    SLOT.SKY, // 6 blue
    SLOT.VIOLET, // 7 violet
    SLOT.STEEL, // 8 grey
    SLOT.BONE, // 9 white
  ] as readonly ColorIndex[],
  gold: SLOT.AMBER,
  silver: SLOT.FOG,
} as const;

/** Parse `#rrggbb` into `[r, g, b]` (0–255). */
export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`Not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

/** WCAG relative luminance of a `#rrggbb` colour. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours (1–21). */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** `rgba()` string for a palette colour with alpha, handy for canvas glows. */
export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
