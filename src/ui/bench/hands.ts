/**
 * Working a part by hand while the circuit runs: flipping a switch, turning a knob, shining
 * light on something. The same on the bench and in the schematic.
 */
import { sfx } from '../../audio/sfx';
import { formatSI, type PartInstance } from '../../engine';
import { DIALS, GENERATOR, SCOPE, SUPPLY } from '../../engine/parts/models';
import { sim } from '../state/sim.svelte';

/** Parts a click or a drag does something to. */
export const HANDS_ON: ReadonlySet<string> = new Set(['button', 'pot', 'switch', 'slide', 'tilt', 'reed']);

/** What the pointer can do to a part while the circuit runs. */
export const HANDS_ON_HINT: Record<string, string> = {
  button: 'Press and hold it.',
  switch: 'Click to flip it.',
  slide: 'Click to slide it across.',
  pot: 'Drag up or down, or scroll, to turn the knob.',
  tilt: 'Click to tilt it, or to set it upright again.',
  reed: 'Click to bring a magnet near, or to take it away.',
  supply: 'Scroll over it to turn its voltage up or down.',
  ldr: 'Scroll over it to shine more or less light on it.',
  solar: 'Scroll over it to shine more or less light on it.',
  phototransistor: 'Scroll over it to shine more or less light on it.',
  tmp36: 'Scroll over it to warm it up or cool it down.',
  ntc: 'Scroll over it to warm it up or cool it down.',
};

/** The next step up or down in a row of settings. */
const stepped = (steps: readonly number[], now: number, by: number): number =>
  steps[Math.min(steps.length - 1, Math.max(0, steps.indexOf(now) + by))]!;

/** Up or down to the next of 1, 2, 5, 10, 20, 50, … */
function round125(x: number, up: boolean): number {
  const steps = [0.5, 1, 2, 5, 10, 20].map((s) => s * 10 ** Math.floor(Math.log10(x)));
  const next = up ? steps.find((s) => s > x * 1.001) : steps.findLast((s) => s < x * 0.999);
  return Number((next ?? x).toPrecision(2));
}

function turnDial(part: PartInstance, label: string, dial: string): string {
  if (dial !== part.props.dial) sim.setLive(part.id, { dial });
  return `${label}: ${DIALS.find((d) => d.key === dial)?.name ?? dial}.`;
}

/** Set a potentiometer's knob (0 to 1). Says what it did. */
export function turnTo(part: PartInstance, label: string, turn: number): string {
  const to = Math.round(Math.min(1, Math.max(0, turn)) * 100) / 100;
  if (Number(part.props.turn) !== to) sim.setLive(part.id, { turn: to });
  return `${label} knob: ${Math.round(to * 100)} %.`;
}

/**
 * Flip a switch, or press something on an instrument (`knob` says what: a setting of a
 * dial, a kind of wave). Says what it did.
 */
export function flip(part: PartInstance, label: string, knob: string | null): string {
  sfx.play('click');
  const set = (props: Record<string, unknown>): void => sim.setLive(part.id, props as PartInstance['props']);
  switch (part.type) {
    case 'meter':
      return turnDial(part, label, knob ?? String(part.props.dial));
    case 'scope': {
      const props = sim.autoset(part.id);
      if (props) set(props);
      return props
        ? `${label} is set up for what comes in.`
        : `Nothing comes in at ${label}: clip channel 1 and its ground clip onto the circuit.`;
    }
    case 'generator':
      if (knob === 'vpp') return `Scroll over this knob to set how high the wave of ${label} is.`;
      if (knob) set({ wave: knob });
      return `${label} makes a ${knob ?? String(part.props.wave)} wave.`;
    case 'switch': {
      const on = !part.props.on;
      set({ on });
      return `${label} is ${on ? 'on' : 'off'}.`;
    }
    case 'tilt': {
      const tilted = !part.props.tilted;
      set({ tilted });
      return `${label} is ${tilted ? 'tilted: its ball rolled off the contacts' : 'upright again'}.`;
    }
    case 'reed': {
      const magnet = !part.props.magnet;
      set({ magnet });
      return `${magnet ? 'A magnet is near' : 'No magnet near'} ${label}.`;
    }
    case 'slide': {
      const right = !part.props.right;
      set({ right });
      return `${label}: slider to the ${right ? 'right' : 'left'}.`;
    }
    default:
      return '';
  }
}

/**
 * Turn a knob, shine more light on it, warm it up: one notch of the mouse wheel. Says what it
 * did, or null when there is nothing to turn.
 */
export function turn(part: PartInstance, label: string, up: boolean, knob: string | null): string | null {
  const num = (key: string, d: number): number => Number(part.props[key] ?? d);
  switch (part.type) {
    case 'pot':
      return turnTo(part, label, num('turn', 0.5) + (up ? 0.05 : -0.05));
    case 'supply': {
      const volts = Math.min(SUPPLY.volts, Math.max(0, num('volts', 5) + (up ? 0.5 : -0.5)));
      sim.setLive(part.id, { volts });
      return `${label} is set to ${volts} V.`;
    }
    case 'meter': {
      const now = DIALS.findIndex((d) => d.key === part.props.dial);
      const next = DIALS[Math.min(DIALS.length - 1, Math.max(0, now + (up ? 1 : -1)))]!.key;
      if (next !== part.props.dial) sfx.play('tick');
      return turnDial(part, label, next);
    }
    case 'scope': {
      // Up brings the signal closer: fewer seconds or volts in a square.
      const by = up ? -1 : 1;
      if (knob === 'volts1' || knob === 'volts2') {
        const volts = stepped(SCOPE.volts, num(knob, 2), by);
        sim.setLive(part.id, { [knob]: volts });
        return `${label}, channel ${knob.at(-1)}: ${formatSI(volts, 'V')} a square.`;
      }
      const time = stepped(SCOPE.times, num('time', 0.1), by);
      sim.setLive(part.id, { time });
      return `${label}: ${formatSI(time, 's')} a square.`;
    }
    case 'generator': {
      if (knob === 'vpp') {
        const vpp = Math.min(GENERATOR.vpp, Math.max(0, num('vpp', 6) + (up ? 0.5 : -0.5)));
        sim.setLive(part.id, { vpp });
        return `${label}: ${vpp} V from bottom to top.`;
      }
      const hz = Math.min(GENERATOR.hzMax, Math.max(GENERATOR.hzMin, round125(num('hz', 1), up)));
      sim.setLive(part.id, { hz });
      return `${label}: ${formatSI(hz, 'Hz')}.`;
    }
    case 'solar':
    case 'phototransistor':
    case 'ldr': {
      const lux = Number(
        Math.min(100000, Math.max(0.1, num('lux', 300) * (up ? 1.5 : 1 / 1.5))).toPrecision(2),
      );
      sim.setLive(part.id, { lux });
      return `Light on ${label}: ${lux} lx.`;
    }
    case 'tmp36':
    case 'ntc': {
      const most = part.type === 'ntc' ? 150 : 125;
      const celsius = Math.min(most, Math.max(-40, num('celsius', 25) + (up ? 5 : -5)));
      sim.setLive(part.id, { celsius });
      return `${label} is at ${celsius} °C.`;
    }
    default:
      return null;
  }
}
