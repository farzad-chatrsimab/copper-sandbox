/**
 * Smoke, and the flash of something popping. How much a part smokes comes from the
 * simulation (its temperature); the puffs themselves are decoration: they leave the part,
 * drift up, grow and thin out in real time. They stand still while the circuit is paused,
 * and there is only a small still plume when somebody prefers less motion.
 */
import type { PartInstance, Pt } from '../../engine';
import { SLOT } from '../../styles/palette';
import { color } from '../../styles/tokens';
import { LOD_BLOCKS, type Camera } from './camera';
import { heartOf, type LiveFrame } from './live';
import type { Scene } from './scene';
import { AP } from './painter';

const { VOID, SLATE, STEEL, FOG, BONE, AMBER, COPPER } = SLOT;

/** Something that is smoking. */
export interface Source {
  id: string;
  /** The middle of its body (bench cells). */
  at: Pt;
  /** How wide the plume starts (cells). */
  width: number;
  /** 0 a first wisp, 1 burning up. */
  amount: number;
}

export interface Puff {
  id: string;
  x: number;
  y: number;
  /** Sideways drift (cells a second). */
  drift: number;
  /** Seconds since it left the part, and how many it lasts. */
  age: number;
  life: number;
  /** Radius when it has just left (cells): it grows from there. */
  size: number;
  /** How thick it is, 0–1. */
  density: number;
  dark: boolean;
}

/** Puffs a second from a part that is burning up. */
const RATE = 12;
/** How fast smoke rises (cells a second) at first. */
const RISE = 3.4;
/** How long the flash of a part that breaks lasts (s). */
export const FLASH = 0.3;

/** A number from 0 to 1 that looks random but is always the same for the same `n`. */
const jitter = (n: number, k: number): number => {
  const v = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** Everything that smokes in this frame. */
export function smoking(scene: Scene, live: LiveFrame): Source[] {
  const out: Source[] = [];
  for (const p of live.netlist.parts) {
    const amount = live.frame.readouts[p.id]?.smoke ?? 0;
    const part = scene.byId.get(p.id)?.part;
    if (amount < 0.02 || !part) continue;
    out.push({ id: p.id, at: heartOf(part), width: plumeWidth(part), amount: Math.min(1, amount) });
  }
  return out;
}

/** Small parts give off a thin thread, a motor a wide one. */
const plumeWidth = (part: PartInstance): number =>
  part.type === 'motor' || part.type === 'speaker' || part.type === 'relay' ? 2 : 1;

export class Smoke {
  puffs: Puff[] = [];
  /** Parts that just broke, and how long ago (s). */
  readonly flashes = new Map<string, number>();
  /** How much of its next puff each part has ready. */
  private ready = new Map<string, number>();
  private count = 0;

  /** A part breaks: a flash, and a first burst of smoke if it is the smoking kind. */
  pop(id: string): void {
    this.flashes.set(id, 0);
    this.ready.set(id, 5);
  }

  /** Let real time go by. */
  advance(sources: readonly Source[], seconds: number): void {
    if (seconds <= 0) return;
    for (const [id, age] of this.flashes) {
      if (age + seconds >= FLASH) this.flashes.delete(id);
      else this.flashes.set(id, age + seconds);
    }
    for (const p of this.puffs) {
      p.age += seconds;
      // Hot smoke shoots up, then cools down and hangs about.
      p.y -= RISE * seconds * Math.max(0.4, 1 - p.age / p.life);
      p.x += p.drift * seconds;
    }
    this.puffs = this.puffs.filter((p) => p.age < p.life);
    const smoking = new Set<string>();
    for (const s of sources) {
      smoking.add(s.id);
      let n = (this.ready.get(s.id) ?? 0.5) + RATE * Math.pow(s.amount, 0.7) * seconds;
      for (; n >= 1; n--) this.puffs.push(this.puff(s));
      this.ready.set(s.id, n);
    }
    for (const id of this.ready.keys()) if (!smoking.has(id) && !this.flashes.has(id)) this.ready.delete(id);
  }

  /**
   * Time stands still. Smoke that belongs to this moment stays where it is (`keep`), or is
   * drawn as a plume that never moves; after rewinding to before it started, it is gone.
   */
  still(sources: readonly Source[], keep: boolean): void {
    this.flashes.clear();
    const has = new Set(sources.map((s) => s.id));
    this.puffs = keep ? this.puffs.filter((p) => has.has(p.id)) : [];
    const there = new Set(this.puffs.map((p) => p.id));
    for (const s of sources) if (!there.has(s.id)) this.puffs.push(...plume(s));
  }

  clear(): void {
    this.puffs = [];
    this.flashes.clear();
    this.ready.clear();
  }

  private puff(s: Source): Puff {
    const n = ++this.count;
    return {
      id: s.id,
      x: s.at[0] + (jitter(n, 1) - 0.5) * s.width,
      y: s.at[1] - 0.2 - jitter(n, 2) * 0.3,
      drift: (jitter(n, 3) - 0.4) * 0.7,
      age: 0,
      life: 1.4 + jitter(n, 4) * 1.1,
      size: 0.28 + 0.16 * jitter(n, 5) + 0.12 * s.amount,
      density: 0.55 + 0.4 * s.amount,
      dark: jitter(n, 6) < 0.35 + 0.3 * s.amount,
    };
  }
}

/** The plume of a part, held still. */
function plume(s: Source): Puff[] {
  return [0, 1, 2, 3].map((i) => ({
    id: s.id,
    x: s.at[0] + [0, 0.35, -0.15, 0.4][i]! * s.width,
    y: s.at[1] - 0.4 - i * 0.75,
    drift: 0,
    age: 0.15 + i * 0.25,
    life: 1.5,
    size: 0.32 + 0.12 * s.amount,
    density: 0.45 + 0.4 * s.amount,
    dark: i % 2 === 0,
  }));
}

/** Smoke drifts slower in slow motion, but never so slowly that it looks frozen. */
export const pace = (speed: number): number => Math.min(2, Math.max(0.2, speed));

// ------------------------------------------------------------------ drawing

/** A disc of whole art pixels around (cx, cy), all in screen pixels but the radius. */
function disc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, unit: number): void {
  const x0 = Math.round(cx / unit) * unit;
  const y0 = Math.round(cy / unit) * unit;
  ctx.beginPath();
  for (let dy = -r; dy < r; dy++) {
    const half = Math.round(Math.sqrt(Math.max(0, r * r - (dy + 0.5) ** 2)));
    if (half) ctx.rect(x0 - half * unit, y0 + dy * unit, 2 * half * unit, unit);
  }
  ctx.fill();
}

export function drawSmoke(ctx: CanvasRenderingContext2D, cam: Camera, scene: Scene, smoke: Smoke): void {
  if (cam.zoom < LOD_BLOCKS) return;
  const unit = cam.zoom / AP;
  // The oldest puffs are the highest and widest: young smoke goes in front of them.
  for (const p of smoke.puffs) {
    const t = p.age / p.life;
    const s = cam.toScreen(p.x, p.y);
    const r = Math.max(2, Math.round(p.size * (1 + 1.5 * t) * AP));
    const fade = p.density * Math.min(1, (1 - t) * 1.6);
    ctx.globalAlpha = 0.75 * fade;
    ctx.fillStyle = color(p.dark ? SLATE : STEEL);
    disc(ctx, s.x, s.y, r, unit);
    ctx.globalAlpha = 0.55 * fade;
    ctx.fillStyle = color(p.dark ? STEEL : FOG);
    disc(ctx, s.x - r * 0.25 * unit, s.y - r * 0.3 * unit, Math.max(1, Math.round(r * 0.6)), unit);
  }
  ctx.globalAlpha = 1;
  for (const [id, age] of smoke.flashes) {
    const part = scene.byId.get(id)?.part;
    if (part) drawFlash(ctx, cam, heartOf(part), age / FLASH, unit);
  }
}

/** A cartoon flash: a bright star that shoots out and is gone. */
function drawFlash(ctx: CanvasRenderingContext2D, cam: Camera, at: Pt, t: number, unit: number): void {
  const s = cam.toScreen(at[0], at[1]);
  const reach = AP * (0.8 + 1.7 * t);
  const from = AP * 1.9 * t;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const long = i % 2 ? reach : reach * 0.72;
    for (let r = from * (i % 2 ? 1 : 0.72); r < long; r += 1) {
      const x = s.x + Math.cos(a) * r * unit;
      const y = s.y + Math.sin(a) * r * unit;
      const w = Math.max(1, Math.round((1 - r / long) * 4)) * unit;
      ctx.fillStyle = color(r > long * 0.7 ? COPPER : AMBER);
      ctx.fillRect(Math.round(x - w / 2), Math.round(y - w / 2), Math.ceil(w), Math.ceil(w));
    }
  }
  if (t > 0.6) return;
  ctx.fillStyle = color(VOID);
  disc(ctx, s.x, s.y, Math.round(AP * (0.75 - 0.5 * t)) + 1, unit);
  ctx.fillStyle = color(BONE);
  disc(ctx, s.x, s.y, Math.round(AP * (0.75 - 0.5 * t)), unit);
}
