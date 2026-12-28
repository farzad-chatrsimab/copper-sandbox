/**
 * A closer look at a circuit in which nothing changes: where the current goes, what it meets on
 * its way, and what it costs. Everything here is read off the running simulation.
 */
import { damageOf, type CompiledPart } from '../../engine';
import { list } from '../../engine/diagnose/words';
import { BATTERIES } from '../../engine/parts/models';
import { A, V, W } from '../words';
import type { Moment } from './moment';
import { SOURCES, type Observer } from './observer';
import { count, name, names, times } from './phrases';

export interface Fact {
  /** What it is about, to say it only once. */
  key: string;
  text: string;
}

/** Parts that a good part of a current goes into (`way` 1) or comes out of (−1) at a net. */
function takers(m: Moment, net: number, amps: number, way: 1 | -1): { p: CompiledPart; amps: number }[] {
  return (m.netlist.nets[net]?.legs ?? [])
    .map((l) => ({ p: m.parts[l.part]!, amps: way * m.amps(m.parts[l.part]!, l.leg) }))
    .filter((t) => t.amps > 0.03 * amps);
}

/** What the current goes through on its way round, as long as it doesn't split up. */
function loop(m: Moment, source: CompiledPart): CompiledPart[] | null {
  const amps = -m.amps(source);
  const path: CompiledPart[] = [];
  let net = source.legs[0]!.net;
  while (path.length < 12) {
    const [next, ...more] = takers(m, net, amps, 1);
    if (!next || more.length || path.includes(next.p)) return null;
    if (next.p === source) return path;
    const out = next.p.legs.filter((_, leg) => -m.amps(next.p, leg) > 0.03 * amps);
    if (out.length !== 1) return null;
    path.push(next.p);
    net = out[0]!.net;
  }
  return null;
}

/** The voltage from where the current goes into a part to where it comes out again. */
function takes(m: Moment, p: CompiledPart): number {
  const legs = p.legs.map((_, leg) => ({ amps: m.amps(p, leg), volts: m.volts(p, leg) }));
  legs.sort((a, b) => b.amps - a.amps);
  return legs[0]!.volts - legs.at(-1)!.volts;
}

function lasting(hours: number): string {
  if (hours < 1.5) return `${count(hours * 60)} minutes`;
  if (hours < 60) return `${count(hours)} hours`;
  return hours < 24 * 60 ? `${count(hours / 24)} days` : `${count(hours / 24 / 30.4)} months`;
}

/** The battery, supply or solar cell that gives the most. */
export const mainSource = (m: Moment): CompiledPart | undefined =>
  m.parts
    .filter((p) => SOURCES.has(p.type) && p.type !== 'generator')
    .reduce<CompiledPart | undefined>((a, b) => (a && m.amps(a) <= m.amps(b) ? a : b), undefined);

/** Nothing flows. Why not? */
function* idle(o: Observer, m: Moment, source: CompiledPart): Generator<Fact> {
  const full = Math.abs(m.across(source));
  if (full < 0.2) return;
  const blocks = (p: CompiledPart) => p.legs.some((_, leg) => Math.abs(m.across(p, 0, leg)) > 0.8 * full);
  const gap = m.parts.find((p) => ['open', 'up'].includes(o.is(p)) && blocks(p));
  const broken = m.parts.find((p) => damageOf(p.type, p.props) && blocks(p));
  if (broken)
    yield {
      key: 'idle',
      text: `No current flows any more: ${name(broken)} ${broken.type === 'fuse' ? 'has blown' : 'is broken'}, and all ${V(full)} stand across it.`,
    };
  else if (gap && o.is(gap) === 'up')
    yield { key: 'idle', text: `No current flows: nobody presses ${name(gap)}. Hold it down and see.` };
  else if (gap)
    yield {
      key: 'idle',
      text: `No current flows: ${name(gap)} is open, and all ${V(full)} stand across it.`,
    };
  else
    yield {
      key: 'idle',
      text: `${name(source)} is ready to push with ${V(full)}, but there is no way round for the current.`,
    };
}

/** Where the current goes. */
function* way(m: Moment, source: CompiledPart): Generator<Fact> {
  const amps = -m.amps(source);
  const volts = Math.abs(m.across(source));
  const path = loop(m, source);
  if (path?.length && path.length < 6) {
    yield {
      key: 'loop',
      text: `A current of ${A(amps)} goes round: out of ${name(source)} at +, through ${names(path)}, and back in at −.`,
    };
    const shares = path.map((p) => ({ p, v: takes(m, p) })).filter((s) => s.v > 0.02 * volts);
    shares.sort((a, b) => b.v - a.v);
    if (shares.length > 1 && shares.length < 5)
      yield {
        key: 'shares',
        text: `The ${V(volts)} of ${name(source)} are shared out: ${list(shares.map((s, k) => `${name(s.p)} ${k ? '' : 'takes '}${V(s.v)}`))}.`,
      };
  } else {
    const ways = takers(m, source.legs[0]!.net, amps, 1).filter((w) => w.p !== source);
    if (ways.length > 1 && ways.length < 5)
      yield {
        key: 'split',
        text: `The current splits up. Of the ${A(amps)} from ${name(source)}, ${list(ways.map((w) => `${A(w.amps)} go through ${name(w.p)}`))}.`,
      };
  }
}

/** What the parts do with it. */
function* work(o: Observer, m: Moment): Generator<Fact> {
  for (const p of m.parts) {
    const key = `${p.type} ${p.id}`;
    const hz = o.beat(p.id);
    switch (p.type) {
      case 'capacitor':
      case 'electrolytic':
        if (hz) yield { key, text: `${name(p)} sets the pace: it fills and empties, ${times(hz)}.` };
        break;
      case 'pot': {
        // A divider: something across its two ends, and somebody at its wiper.
        const joined = p.legs.every((l) => (m.netlist.nets[l.net]?.legs.length ?? 0) > 1);
        const [all, share] = [m.across(p, 0, 2), m.volts(p, 1) - Math.min(m.volts(p, 0), m.volts(p, 2))];
        if (joined && Math.abs(all) > 0.5 && share > 0.02 && !hz)
          yield {
            key,
            text: `${name(p)} divides the ${V(Math.abs(all))} across it: there are ${V(share)} of them at its wiper.`,
          };
        break;
      }
      case 'led':
        if (o.blur(p.id))
          yield {
            key,
            text: `${name(p)} goes on and off ${times(m.read(p, 'blinks'))}. That is too fast for your eyes: they only see how bright it is on average.`,
          };
        break;
      case 'generator': {
        const [low, high] = m.range(p);
        const often = Number(p.props.hz);
        // (Only when all of its ups and downs fit into what was seen since the last look.)
        const range = often >= 40 * m.speed ? `, between ${V(low)} and ${V(high)}` : '';
        if (p.props.wave !== 'dc' && high - low > 1e-3)
          yield { key, text: `${name(p)} goes up and down ${times(often)}${range}.` };
        break;
      }
      case 'opamp':
        for (const n of ['1', '2']) {
          const leg = (what: string) => p.legs.findIndex((l) => l.name === what + n);
          const into = m.swing(
            p,
            p.legs.findIndex((l) => l.name === `in${n}+`),
          );
          const out = m.swing(p, leg('out'));
          if (into > 0.01 && out > 1.5 * into)
            yield {
              key: key + n,
              text: `${name(p)} makes the wave ${(out / into).toFixed(1).replace(/\.0$/, '')} times as big: ${V(into)} come in, and ${V(out)} go out.`,
            };
        }
        break;
      case 'npn':
      case 'pnp': {
        const [ib, ic] = [Math.abs(m.into(p, 'B')), Math.abs(m.into(p, 'C'))];
        if (o.is(p) === 'on' && !hz && ib > 1e-6 && ic > 5 * ib)
          yield { key, text: `${A(ib)} at the base of ${name(p)} are enough to let ${A(ic)} through.` };
        break;
      }
      case 'nmos':
      case 'pmos':
        if (o.is(p) === 'on' && !hz)
          yield {
            key,
            text: `The gate of ${name(p)} takes no current: its ${V(Math.abs(m.read(p, 'vgs')))} are enough to let ${A(Math.abs(m.into(p, 'D')))} through.`,
          };
        break;
      case 'zener': {
        const volts = -m.across(p);
        if (-m.amps(p) > 1e-4 && volts > 1)
          yield { key, text: `${name(p)} lets just enough through to hold the voltage at ${V(volts)}.` };
        break;
      }
      case 'regulator': {
        const [into, out] = [m.volts(p, 0) - m.volts(p, 1), m.volts(p, 2) - m.volts(p, 1)];
        if (o.is(p) === 'works' && out > 1 && -m.amps(p, 2) > 1e-4)
          yield {
            key,
            text: `${name(p)} makes ${V(out)} out of ${V(into)}. The rest turns into heat: ${W(m.watts(p))}.`,
          };
        break;
      }
      case 'flag': {
        const volts = m.volts(p, 0);
        if (m.netlist.nets[p.legs[0]!.net]!.legs.length > 1 && m.swing(p, 0) < 0.1)
          yield { key, text: `There are ${V(volts)} at ${name(p)}.` };
        break;
      }
    }
  }
}

/** Everything there is to say, the most telling things first. */
export function* facts(o: Observer): Generator<Fact> {
  const m = o.moment!;
  const main = mainSource(m);
  const amps = main ? -m.amps(main) : 0;

  if (main && amps >= 1e-5) yield* way(m, main);
  else if (main && m.parts.filter((p) => SOURCES.has(p.type)).length === 1) yield* idle(o, m, main);
  yield* work(o, m);

  const hot = m.parts
    .filter((p) => p.type === 'resistor')
    .reduce<CompiledPart | undefined>((a, b) => (a && m.watts(a) >= m.watts(b) ? a : b), undefined);
  if (hot && m.watts(hot) > 0.04)
    yield {
      key: 'heat',
      text: `${name(hot)} turns ${W(m.watts(hot))} into heat. It can take ${W(Number(hot.props.watts))}.`,
    };

  if (main?.type === 'battery') {
    const { mah = 0 } = BATTERIES[String(main.props.kind)] ?? {};
    const hours = (mah * Number(main.props.charge)) / 1000 / amps;
    if (hours > 0.05 && hours < 24 * 365)
      yield {
        key: 'life',
        text: `If it goes on like this, ${name(main)} is empty in about ${lasting(hours)}.`,
      };
  }
}
