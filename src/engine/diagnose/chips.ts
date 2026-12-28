/** Explanations for chips, lights with several LEDs, and parts that work with light. */
import { POWER_LEGS } from '../devices/chips';
import type { CompiledPart } from '../netlist';
import { damageText } from '../parts/damage';
import {
  arrayLeds,
  chipModel,
  DIODES,
  LED_RATED_CURRENT,
  PHOTO,
  REGULATORS,
  SUPPLY,
  type RegulatorModel,
} from '../parts/models';
import type { FixAction } from '../types';
import type { Case } from './case';
import { f, hot, outlook, resistorAt, share, swinging, type Explain } from './common';
import { A, V, W, an } from './words';

// ------------------------------------------------------------------ lights with several LEDs

/** Whether another light in it is getting too much as well. */
const others = (c: Case): string => {
  if (f(c, 'gone')) return ' It is not the first to go: each light needs a resistor of its own.';
  const more = f(c, 'many') - 1;
  if (more < 1) return '';
  const who = more > 1 ? `${more} others in it get` : 'Another one in it gets';
  return ` ${who} too much as well: each needs a resistor of its own.`;
};

export const lights: Explain = (c) => {
  const { leg, name, led } = arrayLeds(c.part.type, c.part.props.color)[f(c, 'light')]!;
  const i = A(f(c, 'amps'));
  const title = c.say(`${c.name}'s ${name} burned out`, `${c.name}'s ${name} is getting too much current`);
  if (f(c, 'reverse'))
    return {
      title: c.say(title, `${c.name} is connected the wrong way round`),
      detail: `${V(f(c, 'volts'))} ${c.say('pushed', 'pushes')} against it the wrong way. That is more than an LED can hold off, so it ${c.say('broke', 'breaks')} down and ${i} ${c.say('rushed', 'rushes')} through it.`,
      fix: 'Connect its common leg to − and the other legs to +, each through its own resistor.',
    };
  const at = c.leg(leg);
  const r = c.resistor((t) => t.amps(c.id, leg) / LED_RATED_CURRENT, {
    leg: at,
    swap: resistorAt(c, leg),
  });
  const detail =
    `${i} ${c.say('rushed', 'flows')} through it. Every light in there is an LED of its own, made for 20 mA, and 30 mA is its limit.` +
    ` Once it is lit it hardly resists current at all, so something else has to hold it back.${others(c)}`;
  if (!r) return { title, detail, fix: `Put a resistor in series with its ${name}.` };
  const { left, sum } = share(r);
  return {
    title,
    detail,
    fix:
      `${c.advise(r, `in series with its ${name}`)}. At a healthy ${A(LED_RATED_CURRENT)} it takes ${V(led.vf)} ` +
      `and leaves ${V(left)} for the resistor: ${sum}.`,
    actions: [c.fit(r)],
  };
};

export const lightsBackwards: Explain = (c) => {
  // On a wave they get their turn.
  const common = c.part.legs[f(c, 'common')]!.name;
  if (c.part.legs.some((l) => l.name !== common && swinging(c, l.name, common))) return null;
  return {
    title: `${c.name} is connected the wrong way round`,
    detail: `Its common leg is ${V(f(c, 'volts'))} above another leg. The lights in it share their −, and an LED only lets current through from + to −, so they stay dark.`,
    fix: 'Connect its common leg to − and the other legs to +, each through its own resistor.',
  };
};

// ------------------------------------------------------------------ parts around chips

export const bridge: Explain = (c) => {
  const r = c.resistor((t) => t.heatLoad(c.id) / 0.8, { leg: c.leg('~1') });
  return {
    title: hot(c),
    detail:
      `${A(f(c, 'amps'))} ${c.say('rushed', 'flows')} through it, and its diodes are made for ${A(DIODES['1N4001']!.imax)}.` +
      (c.broken ? ` ${damageText('bridge', 'short')}` : outlook(c)),
    fix: r
      ? `Let less current through it. ${c.advise(r, 'in series with one of its inputs')}.`
      : 'Let less current through it: put more resistance in the way.',
    ...(r ? { actions: [c.fit(r)] } : {}),
  };
};

export const phototransistor: Explain = (c) => {
  const settings = [300, 1000, 3000, 1e4, 1e5].map((lux) => ({ part: c.id, props: { lux } }));
  const r = c.resistor((t) => Math.max(t.heatLoad(c.id) / 0.8, Math.abs(t.amps(c.id, 'C')) / PHOTO.imax), {
    settings,
  });
  return {
    title: hot(c),
    detail: `The more light, the more current it lets through: in this light ${A(f(c, 'amps'))}, with ${V(f(c, 'volts'))} across it. That ${c.say('made', 'makes')} ${W(f(c, 'watts'))} of heat, and it can only get rid of about ${W(PHOTO.pmax)}.`,
    fix: r
      ? `${c.advise(r)}, so it is safe even in full daylight.`
      : 'Put a resistor in series with it, so it is safe even in full daylight.',
    ...(r ? { actions: [c.fit(r)] } : {}),
  };
};

export const solar: Explain = (c) => ({
  title: c.say(`${c.name} burned out`, `Current is flowing backwards into ${c.name}`),
  detail: `Something with more volts than the panel makes in this light ${c.say('pushed', 'is pushing')} ${A(f(c, 'amps'))} into its + side. In the dark a solar panel is only a row of diodes: it uses up current instead of making it${c.say(', and here it cooked', '')}.`,
  fix: 'Put a 1N5819 diode in series with its + leg, with the stripe pointing away from the panel: then current can only flow out of it.',
  actions: [{ kind: 'place', label: 'Get a 1N5819 diode', type: 'diode', props: { model: '1N5819' } }],
});

export const reed: Explain = (c) => ({
  title: c.say(`${c.name}'s contacts welded together`, hot(c)),
  detail: `${A(f(c, 'amps'))} ${c.say('went', 'goes')} through its contacts. They are two thin strips that barely touch, made to switch about 0.5 A.${c.say(' Now it stays on, magnet or not.', outlook(c))}`,
  fix: 'Let it switch something small instead, such as the gate of a MOSFET or the coil of a relay, and let that carry the big current.',
});

// ------------------------------------------------------------------ chips

const legLabel = (p: CompiledPart, name: string): string =>
  p.def.legs(p.props).find((l) => l.name === name)!.label;

/** The bench supply that feeds a chip directly, if there is one. */
function feeder(c: Case): CompiledPart | undefined {
  const [plus] = POWER_LEGS[c.part.type]!;
  const net = c.part.legs[c.leg(plus)]!.net;
  return c.scene.netlist.parts.find((p) => p.type === 'supply' && p.legs[0]!.net === net);
}

/** Set the supply that feeds it to other volts, if there is one and that is all it takes. */
function volts(c: Case, to: number): FixAction[] {
  const ps = feeder(c);
  if (!ps || to > SUPPLY.volts) return [];
  return [c.change(`Set ${ps.label} to ${V(to)}`, [{ part: ps.id, props: { volts: to } }])];
}

/** The function generator that a chip gets its power from, if it goes both ways. */
const waves = (c: Case): CompiledPart | undefined => swinging(c, ...POWER_LEGS[c.part.type]!);

const steady = (source: CompiledPart): string =>
  `A chip needs steady volts. Power it from a battery, and let ${source.label} only make the signal.`;

const backwards: Explain = (c) => {
  const { type } = c.part;
  const [plus, minus] = POWER_LEGS[type]!.map((l) => legLabel(c.part, l));
  const source = waves(c);
  return {
    title: c.say(
      `${c.name} burned out`,
      `${c.name} gets its power backwards${source ? ' half of the time' : ''}`,
    ),
    detail:
      (source ? `${source.label} pushes now one way and now the other. ` : '') +
      `Its − supply leg ${c.say('was', 'is')} ${V(f(c, 'volts'))} above its + one${source ? c.say(' just then', ' just now') : ''}. That way round a chip is little more than a diode: current ${c.say('rushed', 'rushes')} straight through it and ${c.say('cooked it', 'cooks it')}.`,
    fix: source ? steady(source) : `Swap its supply: "${plus}" belongs at + and "${minus}" at −.`,
  };
};

const over: Explain = (c) => {
  const m = chipModel(c.part.type, c.part.props.model)!;
  // A 5 V regulator makes what a delicate chip needs, if that is the trouble.
  const tame = m.vmax < 10 && f(c, 'volts') >= REGULATORS['7805']!.vmin;
  const good = m.vmax < 10 ? 5 : Math.floor(m.vmax * 0.75);
  const set = volts(c, good);
  return {
    title: c.say(`${c.name} burned out`, `${c.name} gets too many volts`),
    detail: `It ${c.say('got', 'gets')} ${V(f(c, 'volts'))}, and ${an(m.name)} is made for ${V(m.vmax)} at most. Above that its insides break down and current ${c.say('rushed', 'rushes')} through it.`,
    fix: set.length
      ? `Turn ${feeder(c)!.label} down to ${V(good)}.`
      : `Give it a lower voltage.${tame ? ' A 7805 regulator makes 5 V out of this.' : ''}`,
    ...(set.length
      ? { actions: set }
      : tame
        ? { actions: [{ kind: 'place', label: 'Get a 7805', type: 'regulator', props: { model: '7805' } }] }
        : {}),
  };
};

const weak: Explain = (c) => {
  const m = chipModel(c.part.type, c.part.props.model)!;
  const good = Math.ceil(m.vmin + 0.5);
  const set = volts(c, good);
  const source = waves(c);
  return {
    title: `${c.name} doesn't get enough volts`,
    detail: `It gets ${V(f(c, 'volts'))}, and ${an(m.name)} needs at least ${V(m.vmin)} to work properly.`,
    fix: source ? steady(source) : `Give it ${V(m.vmin)} or more.`,
    ...(set.length ? { actions: set } : {}),
  };
};

/** Too much current at one of its legs, or simply too much heat. */
const worked: Explain = (c) => {
  const m = chipModel(c.part.type, c.part.props.model)!;
  const leg = c.part.legs[f(c, 'leg')];
  const base = {
    title: hot(c),
    detail:
      `${A(f(c, 'out'))} ${c.say('went', 'goes')} through its leg "${leg ? legLabel(c.part, leg.name) : ''}", and it ${c.say('made', 'makes')} ${W(f(c, 'watts'))} of heat. ` +
      `${an(m.name)[0]!.toUpperCase()}${an(m.name).slice(1)} is made for ${A(m.imax)} at most.${outlook(c)}`,
  };
  const r =
    leg &&
    c.resistor((t) => Math.max(t.heatLoad(c.id) / 0.8, Math.abs(t.amps(c.id, leg.name)) / m.imax), {
      leg: f(c, 'leg'),
      swap: resistorAt(c, leg.name),
    });
  if (!r) return { ...base, fix: 'Let less current through that leg.' };
  return { ...base, fix: `${c.advise(r, 'in series with that leg')}.`, actions: [c.fit(r)] };
};

/** Whatever happens to a chip: the same causes make it suffer and break. */
export const chip: Explain = (c, code) => {
  const m = chipModel(c.part.type, c.part.props.model)!;
  if (f(c, 'reverse')) return backwards(c, code);
  if (f(c, 'volts') > m.vmax) return over(c, code);
  return code === 'chip-weak' ? weak(c, code) : worked(c, code);
};

const regulator = (c: Case): RegulatorModel => chipModel('regulator', c.part.props.model) as RegulatorModel;

export const regulatorStarved: Explain = (c) => {
  const m = regulator(c);
  const good = m.vmin + 1;
  const set = volts(c, good);
  return {
    title: `${c.name} doesn't get enough volts to work with`,
    detail: `${an(m.name)[0]!.toUpperCase()}${an(m.name).slice(1)} can only take volts away, and it needs about 2 V for itself. It gets ${V(f(c, 'volts'))}, so ${V(f(c, 'gives'))} comes out instead of ${V(m.volts)}.`,
    fix: `Feed it at least ${V(m.vmin)}.`,
    ...(set.length ? { actions: set } : {}),
  };
};

export const regulatorHot: Explain = (c) => {
  const m = regulator(c);
  const good = m.vmin + 0.5;
  const drop = f(c, 'volts') - m.volts;
  const base = {
    title: `${c.name} got too hot and switched itself off`,
    detail:
      `${V(f(c, 'volts'))} goes in and ${V(m.volts)} should come out: the ${V(drop)} between them turn into heat, ${W(drop / 10)} for every 100 mA. ` +
      `Without a heatsink it can get rid of about 2.5 W. It protects itself: off at about 155 °C, on again once it has cooled down.`,
  };
  // From cold, or it would still be switched off.
  const cold = c.scene.try([], true);
  const out = cold.settle() ? Math.abs(cold.amps(c.id, 'out')) : 0;
  if (out > m.imax)
    return {
      ...base,
      detail: `Its output is asked for far more than it can give: it holds back at ${A(out)}, and it is made for ${A(m.imax)}. That makes more heat than it can get rid of. It protects itself: off at about 155 °C, on again once it has cooled down.`,
      fix: 'Look at what is connected to its output: something there hardly holds the current back. Put more resistance in the way.',
    };
  const cooler = (changes: Parameters<typeof c.scene.try>[0]): boolean => {
    const t = c.scene.try(changes, true);
    return t.settle() && t.heatLoad(c.id) < 0.9;
  };
  const ps = feeder(c);
  if (ps && good < f(c, 'volts') && cooler([{ part: ps.id, props: { volts: good } }]))
    return { ...base, fix: `Feed it fewer volts: ${V(good)} is enough.`, actions: volts(c, good) };
  return {
    ...base,
    fix: `Let less current out of it${drop > 3 ? `, or feed it fewer volts (${V(good)} is enough)` : ''}.`,
  };
};
