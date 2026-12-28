import { DEFAULT_THEME, THEME_IDS, type ThemeId } from '../../styles/palette';

export type MotionPref = 'system' | 'reduce' | 'full';

/**
 * Which way the animated dots move. Conventional current flows from + to −; the electrons
 * that actually move in a metal wire drift the other way, from − to +.
 */
export type FlowStyle = 'conventional' | 'electron';

/** Resistors in a schematic: a box (IEC, most of the world) or a zigzag (the United States). */
export type ResistorStyle = 'box' | 'zigzag';

/** Everything the user can change in Settings. Persisted in localStorage. */
export interface SettingsData {
  sound: boolean;
  volume: number;
  crt: boolean;
  motion: MotionPref;
  theme: ThemeId;
  showBoot: boolean;
  flow: FlowStyle;
  /** Animate current as moving dots. */
  currentDots: boolean;
  /** Colour wires and legs by their voltage. */
  voltageColors: boolean;
  /** Say in words what goes on. */
  narration: boolean;
  /** Say so when somebody discovers something. */
  discoveries: boolean;
  minimap: boolean;
  /** Show part labels (R1, LED1) on the bench. */
  labels: boolean;
  resistors: ResistorStyle;
  /** Keep the bench in sight next to the schematic and the charges. */
  sideBySide: boolean;
}

export const DEFAULT_SETTINGS: SettingsData = {
  sound: true,
  volume: 0.6,
  crt: true,
  motion: 'system',
  theme: DEFAULT_THEME,
  showBoot: true,
  flow: 'conventional',
  currentDots: true,
  voltageColors: true,
  narration: false,
  discoveries: true,
  minimap: true,
  labels: true,
  resistors: 'box',
  sideBySide: false,
};

export const SETTINGS_KEY = 'copper-sandbox:settings:v1';

const BOOLEANS = [
  'sound',
  'crt',
  'showBoot',
  'currentDots',
  'voltageColors',
  'narration',
  'discoveries',
  'minimap',
  'labels',
  'sideBySide',
] as const;

/** Merge untrusted stored data over the defaults, dropping anything malformed. */
export function sanitizeSettings(raw: unknown): SettingsData {
  const out: SettingsData = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  for (const k of BOOLEANS) {
    if (typeof r[k] === 'boolean') out[k] = r[k];
  }
  if (typeof r.volume === 'number' && Number.isFinite(r.volume)) {
    out.volume = Math.min(1, Math.max(0, r.volume));
  }
  if (r.motion === 'system' || r.motion === 'reduce' || r.motion === 'full') out.motion = r.motion;
  if (typeof r.theme === 'string' && (THEME_IDS as string[]).includes(r.theme))
    out.theme = r.theme as ThemeId;
  if (r.flow === 'conventional' || r.flow === 'electron') out.flow = r.flow;
  if (r.resistors === 'box' || r.resistors === 'zigzag') out.resistors = r.resistors;
  return out;
}
