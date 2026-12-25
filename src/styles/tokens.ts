/**
 * Semantic design tokens: *roles* mapped onto palette slots.
 *
 * Both CSS (through custom properties set by {@link applyTheme}) and the canvas renderer
 * (through {@link color}) read colours from here, so there is exactly one source of truth.
 */
import { DEFAULT_THEME, SLOT, THEMES, type ColorIndex, type Palette, type ThemeId } from './palette';

/** UI roles used by Svelte components (exposed as `--ui-<role>` CSS variables). */
export const UI = {
  bg: SLOT.VOID,
  panel: SLOT.INK,
  panelHi: SLOT.SLATE,
  border: SLOT.STEEL,
  textDim: SLOT.FOG,
  text: SLOT.BONE,
  accent: SLOT.COPPER,
  accent2: SLOT.PATINA,
  danger: SLOT.BRICK,
  ok: SLOT.LIME,
  info: SLOT.SKY,
  warn: SLOT.AMBER,
  focus: SLOT.AMBER,
  select: SLOT.MAT,
  bench: SLOT.MAT,
  grid: SLOT.GRID,
} as const satisfies Record<string, ColorIndex>;

/** Electrical colours (canvas + legends). */
export const SIGNAL = {
  /** The + side of a supply and the red breadboard rail. */
  plus: SLOT.BRICK,
  /** The − side of a supply, ground and the blue breadboard rail. */
  minus: SLOT.SKY,
  /** Conventional current: dots flowing from + to −. */
  current: SLOT.AMBER,
  /** Electrons: dots flowing from − to +. */
  electron: SLOT.SKY,
  /** Nothing connected: no voltage at all. */
  floating: SLOT.STEEL,
  /** Too much: heat, smoke, a short. */
  danger: SLOT.BRICK,
  /** Copper itself: wires, legs, pads. */
  copper: SLOT.COPPER,
  /** The two channels of an oscilloscope. */
  ch1: SLOT.AMBER,
  ch2: SLOT.VIOLET,
} as const satisfies Record<string, ColorIndex>;

/**
 * Voltage colouring, from 0 V up to the highest voltage on the bench: a short ramp of
 * palette colours so the bench keeps its 16-colour look. Negative voltages use violet.
 */
export const VOLT_RAMP: readonly ColorIndex[] = [
  SLOT.SKY,
  SLOT.PATINA,
  SLOT.LIME,
  SLOT.AMBER,
  SLOT.COPPER,
  SLOT.BRICK,
];
export const VOLT_NEGATIVE: ColorIndex = SLOT.VIOLET;

let current: Palette = THEMES[DEFAULT_THEME].colors;
let currentId: ThemeId = DEFAULT_THEME;
const listeners = new Set<(palette: Palette) => void>();

/** The active palette's colour for a slot, as `#rrggbb`. */
export function color(index: ColorIndex | number): string {
  return current[index & 15]!;
}

export function activePalette(): Palette {
  return current;
}

export function activeThemeId(): ThemeId {
  return currentId;
}

/** Subscribe to theme changes (the canvas uses this to rebuild its sprite caches). */
export function onPaletteChange(fn: (palette: Palette) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Build the CSS custom properties for a palette: `--c0`…`--c15` plus `--ui-*` and `--sig-*` roles. */
export function cssVariables(palette: Palette): Record<string, string> {
  const vars: Record<string, string> = {};
  palette.forEach((hex, i) => (vars[`--c${i}`] = hex));
  for (const [role, slot] of Object.entries(UI)) {
    vars[`--ui-${kebab(role)}`] = `var(--c${slot})`;
  }
  for (const [role, slot] of Object.entries(SIGNAL)) {
    vars[`--sig-${kebab(role)}`] = `var(--c${slot})`;
  }
  return vars;
}

/** Activate a theme: updates CSS variables on `root` (if given) and notifies canvas listeners. */
export function applyTheme(id: ThemeId, root?: HTMLElement): void {
  const theme = THEMES[id] ?? THEMES[DEFAULT_THEME];
  current = theme.colors;
  currentId = theme.id;
  if (root) {
    for (const [name, value] of Object.entries(cssVariables(theme.colors))) {
      root.style.setProperty(name, value);
    }
    const meta = root.ownerDocument.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', theme.colors[SLOT.VOID]!);
  }
  listeners.forEach((fn) => fn(current));
}

function kebab(s: string): string {
  return s.replace(/[A-Z0-9]/g, (c) => '-' + c.toLowerCase());
}
