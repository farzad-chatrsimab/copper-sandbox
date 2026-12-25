/**
 * What is going on at the thing under the pointer while the circuit runs, in a few numbers:
 * the voltage at a hole, the current in a wire, both across and through a part.
 */
import { formatSI, legName, type Netlist } from '../../engine';
import { ampsText, clampedWire, joined, netVolts, NO_VOLTS, swings, wireAmps, type LiveFrame } from './live';
import type { Pick, Scene } from './scene';

/** Heat that isn't worth mentioning (W). */
export const NO_WATTS = 1e-6;

export const voltsText = (v: number): string => formatSI(Math.abs(v) < NO_VOLTS ? 0 : v, 'V');

/** Both ends of a part go up and down, so there is no telling how far apart they get. */
const TOO_QUICK = 'Up and down too quickly to read off: put an oscilloscope on it';

/** What the voltage from one net to another (or to 0 V) moves between, when it is too quick to follow. */
function between(live: LiveFrame, plus: number | undefined, minus?: number): [number, number] | null {
  const a = swings(live, plus);
  if (minus === undefined) return a;
  const b = swings(live, minus);
  if (a && b) return [NaN, NaN];
  if (a) return [a[0] - netVolts(live, minus), a[1] - netVolts(live, minus)];
  return b && [netVolts(live, plus) - b[1], netVolts(live, plus) - b[0]];
}

/** The voltage from one net to another (or to 0 V). Empty when there is nothing to measure. */
export function voltageText(live: LiveFrame, plus: number | undefined, minus?: number): string {
  const v = netVolts(live, plus) - (minus === undefined ? 0 : netVolts(live, minus));
  if (Number.isNaN(v)) return '';
  const range = between(live, plus, minus);
  if (!range) return voltsText(v);
  const [lo, hi] = range;
  if (Number.isNaN(lo)) return TOO_QUICK;
  const small = Math.max(Math.abs(lo), Math.abs(hi)) / 200;
  const neat = (x: number): string => voltsText(Math.abs(x) < small ? 0 : x);
  return `between ${neat(lo)} and ${neat(hi)}`;
}

/** "4.98 V, 12.3 mA through it", or an empty text when there is nothing to say. */
export function readingAt(scene: Scene, live: LiveFrame, pick: Pick): string {
  const { netlist: nl, frame } = live;
  switch (pick.kind) {
    case 'hole':
    case 'leg':
      return voltageText(live, nl.pointNet.get(pick.at.join()));
    case 'end':
    case 'wire':
    case 'bend': {
      const volts = voltageText(live, nl.wireNet.get(pick.wire));
      const amps = wireAmps(live, scene, pick.wire);
      return volts && amps !== null ? `${volts}, ${ampsText(amps)} through it` : volts;
    }
    case 'part': {
      const p = nl.parts[nl.partIndex.get(pick.part) ?? -1];
      const shape = scene.byId.get(pick.part);
      if (!p || !shape) return '';
      const net = (leg: number): number | undefined => p.legs[leg]?.net;
      switch (p.type) {
        case 'flag':
          return joined(nl, p, 0) ? voltageText(live, net(0)) : '';
        case 'clamp': {
          const wire = clampedWire(scene, shape.part);
          const amps = wire === null ? null : wireAmps(live, scene, wire);
          return amps === null ? '' : ampsText(amps);
        }
        case 'meter':
        case 'scope':
        case 'ground':
          return '';
      }
      if (p.legs.length === 2) {
        const across = voltageText(live, net(0), net(1));
        const range = between(live, net(0), net(1));
        if (!across || (range && Number.isNaN(range[0]))) return across;
        const amps = ampsText(frame.i[p.legBase] ?? 0);
        if (p.def.refLeg) return range ? across : `${across}, gives ${amps}`;
        const watts = Math.abs(frame.p[p.index] ?? 0);
        const heat = watts > NO_WATTS ? `, ${formatSI(watts, 'W')} of heat` : '';
        // (A current that goes back and forth has no average worth telling.)
        const through = !range
          ? `, ${amps} through it`
          : range[0] * range[1] < -0.01 * Math.max(...range.map((x) => x * x))
            ? ''
            : `, ${amps} on average through it`;
        return `${across} across it${through}${heat}`;
      }
      if (p.legs.length > 4) return '';
      return p.legs
        .map((l) => [l.label.split(' (')[0]!, voltageText(live, l.net)] as const)
        .filter(([, volts]) => volts)
        .map(([name, volts]) => `${name} ${volts}`)
        .join(', ');
    }
    default:
      return '';
  }
}

/** Which legs a net joins: "Joined here: R1 (leg 2), LED1 (anode)." */
export function netText(nl: Netlist, net: number): string {
  const legs = (nl.nets[net]?.legs ?? []).map((l) => {
    const p = nl.parts[l.part]!;
    return p.legs.length > 1 ? `${p.label} (${legName(p.legs[l.leg]!.label)})` : p.label;
  });
  const MOST = 6;
  const shown = legs.length > MOST ? [...legs.slice(0, MOST - 1), `${legs.length - MOST + 1} more`] : legs;
  return shown.length ? `Joined here: ${shown.join(', ')}.` : '';
}
