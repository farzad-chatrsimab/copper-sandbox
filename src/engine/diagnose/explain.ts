/**
 * What went wrong, why, and what would help, in plain language. One function per kind of
 * trouble. The numbers come from the circuit at that moment; the fixes are tried out on a
 * copy of it first (see ./whatif), so "use 390 Ω" is an answer for this circuit, not a rule
 * of thumb.
 */
import type { CompiledPart } from '../netlist';
import { damageOf, damageProps, damageText } from '../parts/damage';
import {
  BATTERIES,
  BJTS,
  BULBS,
  DIODES,
  FUSES,
  GENERATOR,
  LED_MAX_CURRENT,
  LED_RATED_CURRENT,
  LEDS,
  MOSFETS,
  MOTOR,
  RELAYS,
  SUPPLY,
} from '../parts/models';
import type { Diagnostic, FixAction, PartChange, Props } from '../types';
import { eValues } from '../units';
import { Case, type Read, type ResistorFix } from './case';
import {
  bridge,
  chip,
  lights,
  lightsBackwards,
  phototransistor,
  reed,
  regulatorHot,
  regulatorStarved,
  solar,
} from './chips';
import {
  f,
  hot,
  outlook,
  resistorAt,
  share,
  swing,
  swinging,
  type Explain,
  type Explanation,
} from './common';
import { generatorLoaded, meterFuse, meterLive, THROUGH } from './instruments';
import { busiest, followCurrent, inSeries, sideBySide } from './trace';
import { EXTRA, type Change, type Harm } from './whatif';
import { A, V, W, an, list, named, ohm, rating, ratingFor } from './words';

// ------------------------------------------------------------------ LEDs

const isLed = (p: CompiledPart): boolean => p.type === 'led';

/** The resistor these LEDs (one, or several in a row) need, with the sum that gives it. */
function ledResistor(c: Case, r: ResistorFix, leds: CompiledPart[]): string {
  const take = leds.reduce((v, p) => v + LEDS[String(p.props.color)]!.vf, 0);
  const { left, sum } = share(r);
  return (
    `${c.advise(r, leds.length > 1 ? 'in series with them' : undefined)}. At a healthy ${A(LED_RATED_CURRENT)} the ${leds.length > 1 ? 'LEDs take' : 'LED takes'} ${V(take)} ` +
    `and ${leds.length > 1 ? 'leave' : 'leaves'} ${V(left)} for the resistor: ` +
    `${sum}.`
  );
}

const ledCurrent =
  (id: string): Read =>
  (t) =>
    t.amps(id, 'a') / LED_RATED_CURRENT;

const led: Explain = (c) => {
  const i = A(f(c, 'amps'));
  if (f(c, 'reverse'))
    return {
      title: c.say(`${c.name} burned out`, `${c.name} is in backwards`),
      detail: `It ${c.say('was', 'is')} in backwards, and ${V(f(c, 'volts'))} is more than an LED can hold off that way round. It ${c.say('broke', 'breaks')} down and ${i} ${c.say('rushed', 'rushes')} through it.`,
      ...turnLed(c),
    };
  // Several in a row suffer the same current.
  const row = [c.part, ...c.series().filter(isLed)].sort((p, q) => p.index - q.index);
  const many = !c.broken && row.length > 1;
  const r = c.resistor(ledCurrent(c.id));
  const why = r?.swap
    ? `${named(r.swap)} ${c.say('let', 'lets')} too much through.`
    : `Once it is lit, an LED hardly resists current at all, so something else has to hold it back.`;
  return {
    title: c.say(
      `${c.name} burned out`,
      many
        ? `${list(row.map((p) => p.label))} are getting too much current`
        : `${c.name} is getting too much current`,
    ),
    detail:
      `${i} ${c.say('rushed', 'flows')} through ${many ? 'them' : 'it'}. A 5 mm LED is made for 20 mA, and 30 mA is its limit` +
      `${c.say('.', ': past that it shines very bright, runs hot and wears out.')} ${why}`,
    ...(r
      ? { fix: ledResistor(c, r, row), actions: [c.fit(r)] }
      : { fix: 'Put a resistor in series with it, or a bigger one if it has one.' }),
    ...(many ? { parts: row.map((p) => p.id) } : {}),
  };
};

/** Turn an LED round, and give it a resistor if it would burn out the moment it lights. */
function turnLed(c: Case): { fix: string; actions: FixAction[] } {
  const turned = { part: c.id, flip: true as const };
  const flip = c.change(`Turn ${c.name} round`, [turned]);
  const side = 'the long leg (+) belongs on the side the current comes from';
  const t = c.scene.try([turned]);
  const most = Math.max(t.now() ? t.amps(c.id, 'a') : 0, t.settle() ? t.amps(c.id, 'a') : 0);
  const r = most > LED_MAX_CURRENT ? c.resistor(ledCurrent(c.id), { with: [turned] }) : null;
  if (!r) return { fix: `Turn it round: ${side}.`, actions: [flip] };
  const both = c.fit(r, [turned], `turn ${c.name} round`);
  if (both.kind === 'change')
    return {
      fix: `Turn it round: ${side}. ${c.advise(r)} as well: without that it would get ${A(most)}, far too much.`,
      actions: [both],
    };
  return {
    fix: `${c.advise(r)} first: without that it would get ${A(most)}, far too much. Then turn it round: ${side}.`,
    // One step at a time. A broken one doesn't get a second opinion after the first, so it gets both.
    actions: c.broken ? [both, flip] : [both],
  };
}

const backwards: Explain = (c, code) => {
  if (c.part.type.endsWith('mos')) return mosfet(c, code);
  const nl = c.scene.netlist;
  const [a, k] = c.part.legs.map((l) => l.net) as [number, number];
  // Two of them back to back: one is always the wrong way round, and meant to be.
  const pair = nl.parts.some(
    (p) =>
      p !== c.part &&
      ['led', 'diode', 'zener'].includes(p.type) &&
      p.legs[0]!.net === k &&
      p.legs[1]!.net === a,
  );
  if (pair) return null;
  const [plus, minus] = c.part.legs.map((l) => l.name) as [string, string];
  // On a wave its turn comes.
  if (swinging(c, plus, minus)) return null;
  const t = c.scene.try([{ part: c.id, flip: true }]);
  const works = (t.now() && t.amps(c.id, plus) > 1e-4) || (t.settle() && t.amps(c.id, plus) > 1e-4);
  if (!works) return null;
  const lamp = isLed(c.part);
  return {
    title: `${c.name} is in backwards`,
    detail: `${V(f(c, 'volts'))} pushes against it the wrong way. ${
      lamp
        ? 'An LED only lets current through one way, so it stays dark.'
        : 'It only works one way round, so it stays quiet.'
    }`,
    ...(lamp
      ? turnLed(c)
      : {
          fix: 'Turn it round: its + leg belongs on the side the current comes from.',
          actions: [c.change(`Turn ${c.name} round`, [{ part: c.id, flip: true }])],
        }),
  };
};

// ------------------------------------------------------------------ resistors and friends

const resistor: Explain = (c) => {
  const watts = f(c, 'watts');
  const own = c.part.props.watts as number;
  const heat = `${W(watts)} of heat`;
  const base = {
    title: hot(c, 'burned up'),
    detail: c.say(
      `It had ${V(f(c, 'volts'))} across it and ${A(f(c, 'amps'))} through it, which makes ${heat}. It is a ${rating(own)} resistor, so it cooked until it broke.`,
      `${V(f(c, 'volts'))} across it and ${A(f(c, 'amps'))} through it make ${heat}, but it is a ${rating(own)} resistor.${outlook(c)}`,
    ),
  };
  // Feeding an LED too much: the value is wrong, not the size.
  const leds = c.series().filter(isLed);
  if (leds.length && f(c, 'amps') > LED_MAX_CURRENT) {
    const r = c.resistor(ledCurrent(leds[0]!.id), { swap: c.part });
    if (r)
      return {
        ...base,
        detail: `${base.detail} It ${c.say('let', 'lets')} too much through for ${list(leds.map((p) => p.label))} as well.`,
        fix: ledResistor(c, r, leds),
        actions: [c.fit(r)],
      };
  }
  // A bigger one of the same value…
  const size = ratingFor(watts);
  // …or a higher value: less current makes less heat (from where we are, upwards).
  const t = c.scene.try([]);
  const load = c.judge((q) => q.heatLoad(c.id));
  const more = eValues(Math.max(1, c.part.props.ohms as number) * 1.01, 10e6).find((ohms) => {
    t.set(c.id, { ohms });
    return load(t) <= 0.8;
  });
  const actions: FixAction[] = [];
  if (size)
    actions.push(c.change(`Change ${c.name} to ${rating(size)}`, [{ part: c.id, props: { watts: size } }]));
  if (more)
    actions.push(c.change(`Change ${c.name} to ${ohm(more)}`, [{ part: c.id, props: { ohms: more } }]));
  const less = more ? `at least ${ohm(more)}: less current makes less heat` : '';
  return {
    ...base,
    fix: size
      ? `Use a ${rating(size)} resistor${less ? `, or one of ${less}` : ''}.`
      : `That is more heat than any resistor in the drawer can take.${less ? ` Use ${less}.` : ' Let less current through it.'}`,
    actions,
  };
};

const pot: Explain = (c) => {
  const ends = [0, 0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 0.95, 0.98, 1];
  const light = c.series().find(isLed);
  const settings = ends.map((turn) => ({ part: c.id, props: { turn } }));
  const r = c.resistor((t) => Math.max(t.heatLoad(c.id) / 0.8, light ? ledCurrent(light.id)(t) : 0), {
    settings,
    leg: c.leg('w'),
  });
  return {
    title: hot(c),
    detail:
      `With its knob here, only ${ohm(Math.round(f(c, 'ohms')))} of its track ${c.say('was', 'is')} left to hold the current back. ` +
      `${A(f(c, 'amps'))} through that short stretch ${c.say('made', 'makes')} ${W(f(c, 'watts'))} of heat, more than it can get rid of.`,
    fix: r
      ? `${c.advise(r, 'in series with its middle leg')}, so something always holds the current back, wherever the knob is.`
      : 'Put a resistor in series with its middle leg, so something always holds the current back.',
    ...(r ? { actions: [c.fit(r)] } : {}),
  };
};

const ldr: Explain = (c) => {
  const settings = [100, 300, 1000, 3000, 1e4, 1e5].map((lux) => ({ part: c.id, props: { lux } }));
  const r = c.resistor((t) => t.heatLoad(c.id) / 0.8, { settings });
  return {
    title: hot(c),
    detail: `The more light, the less it resists: in this light ${A(f(c, 'amps'))} ${c.say('went', 'goes')} through it and ${c.say('made', 'makes')} ${W(f(c, 'watts'))} of heat. It can only get rid of about 0.1 W.`,
    fix: r
      ? `${c.advise(r)}, so it is safe even in full daylight.`
      : 'Put a resistor in series with it, so it is safe even in full daylight.',
    ...(r ? { actions: [c.fit(r)] } : {}),
  };
};

/** Parts that simply get too many volts: put a resistor in series. */
const tooMuch =
  (detail: (c: Case) => string, general: string): Explain =>
  (c) => {
    const r = c.resistor((t) => t.heatLoad(c.id) / 0.8);
    return {
      title: hot(c),
      detail: detail(c) + outlook(c),
      fix: r ? `${c.advise(r)}.` : general,
      ...(r ? { actions: [c.fit(r)] } : {}),
    };
  };

const inductor = tooMuch(
  (c) =>
    `Once the current is steady, a coil is just a long piece of wire: it holds hardly anything back. ${A(f(c, 'amps'))} ${c.say('went', 'goes')} through it and ${c.say('made', 'makes')} ${W(f(c, 'watts'))} of heat.`,
  'Put something in series that holds the current back.',
);

const buzzer = tooMuch(
  (c) =>
    `It ${c.say('got', 'gets')} ${V(f(c, 'volts'))} and ${c.say('made', 'makes')} ${W(f(c, 'watts'))} of heat. It is made for 3 to 12 V.`,
  'Give it a lower voltage.',
);

const speaker: Explain = (c) => ({
  title: hot(c),
  detail:
    `${A(f(c, 'amps'))} ${c.say('went', 'goes')} through its coil and ${c.say('made', 'makes')} ${W(f(c, 'watts'))} of heat. ` +
    `Sound is a changing current. A steady one only pushes the cone out and cooks the coil.${outlook(c)}`,
  fix: 'Put a 100 µF capacitor in series with it (its + leg towards the + side): it lets the changes through and stops the steady part.',
  actions: [
    {
      kind: 'place',
      label: 'Get a 100 µF capacitor',
      type: 'electrolytic',
      props: { farads: 100e-6, volts: 16 },
    },
  ],
});

// ------------------------------------------------------------------ diodes

const COILS = ['relay', 'inductor', 'motor'];

/** The coil a two-legged part sits right across, if there is one. */
function coilAcross(c: Case): CompiledPart | undefined {
  const [a, b] = c.part.legs.map((l) => l.net) as [number, number];
  return c.scene.netlist.parts.find((p) => {
    if (!COILS.includes(p.type)) return false;
    const nets = p.legs.map((l) => l.net);
    return p !== c.part && nets.includes(a) && nets.includes(b);
  });
}

const diode: Explain = (c) => {
  const model = String(c.part.props.model);
  const m = DIODES[model]!;
  const base = {
    title: hot(c),
    detail:
      `${A(f(c, 'amps'))} ${c.say('rushed', 'flows')} through it, and ${an(model)} is made for ${A(m.imax)}.` +
      (c.broken ? ` ${damageText('diode', 'short')}` : outlook(c)),
  };
  const coil = coilAcross(c);
  const turned = c.scene.try([{ part: c.id, flip: true }]);
  if (coil && turned.settle() && turned.heatLoad(c.id) < 0.01)
    return {
      ...base,
      fix: `Turn it round. Across a coil like ${coil.label}, a diode goes in backwards, with its stripe towards the + side: it does nothing until the coil is switched off, and then it catches the kick.`,
      actions: [c.change(`Turn ${c.name} round`, [{ part: c.id, flip: true }])],
    };
  const bigger = c.scene.try([{ part: c.id, props: { model: '1N4001' } }]);
  if (model !== '1N4001' && bigger.settle() && bigger.heatLoad(c.id) < 0.8)
    return {
      ...base,
      fix: 'Use a 1N4001: it is made for 1 A.',
      actions: [c.change(`Change ${c.name} to a 1N4001`, [{ part: c.id, props: { model: '1N4001' } }])],
    };
  const r = c.resistor((t) => t.amps(c.id, 'a') / (m.imax / 10));
  return {
    ...base,
    fix: `Forwards, a diode hardly resists current at all: something in series has to. ${r ? `${c.advise(r)}.` : ''}`.trim(),
    ...(r ? { actions: [c.fit(r)] } : {}),
  };
};

const zener: Explain = (c) => {
  const volts = c.part.props.volts as number;
  const wrong = !f(c, 'reverse');
  const turned = { part: c.id, flip: true as const };
  // Half of what it can take leaves room for the supply to wander.
  const half: Read = (t) => t.heatLoad(c.id) / 0.5;
  const r = (wrong && c.resistor(half, { with: [turned] })) || c.resistor(half);
  const flip = c.change(`Turn ${c.name} round`, [turned]);
  const round = 'turn it round (stripe towards the + side)';
  let fix = `${r ? c.advise(r) : 'Put a resistor in series with it'}.`;
  let actions: FixAction[] = r ? [c.fit(r)] : [];
  if (wrong && r) {
    // The resistor has to survive until the Zener is turned, too.
    const t = c.scene.try([c.fitted(r)]);
    if (t.settle()) r.watts = Math.max(r.watts, ratingFor(t.heat(r.swap?.id ?? EXTRA)) ?? 2);
    const both = c.fit(r, [turned], `turn ${c.name} round`);
    fix = both.kind === 'change' ? `${c.advise(r)} and ${round}.` : `${c.advise(r)} first, then ${round}.`;
    actions = both.kind === 'change' ? [both] : [both, flip];
  } else if (wrong) {
    fix += ` Then ${round}.`;
    actions = [flip];
  }
  const why = wrong
    ? `It is in forwards, where a Zener is just an ordinary diode.`
    : `A Zener holds ${V(volts)} by letting through as much current as that takes, so something has to take up the rest of the voltage.`;
  return {
    title: hot(c),
    detail:
      `${A(f(c, 'amps'))} ${c.say('rushed', 'flows')} through it, and ${an(`${V(volts)}`)} one can carry about ${A(0.5 / volts)}. ${why}` +
      (c.broken ? ` ${damageText('zener', 'short')}` : outlook(c)),
    fix,
    actions,
  };
};

// ------------------------------------------------------------------ transistors

/** Parts around a transistor that carry on where a small one gives up. */
function bigMosfet(type: string): { advice: string; actions: FixAction[] } {
  const p = type === 'pnp' || type === 'pmos';
  const model = p ? 'IRF9540' : 'IRLZ44N';
  const m = MOSFETS[model]!;
  return {
    advice: `Use a power MOSFET such as the ${model}, made for up to ${A(m.idmax)}. Its legs come in a different order (${m.pinout.join(', ')}), so check the wiring.`,
    actions: [{ kind: 'place', label: `Get ${an(model)}`, type: p ? 'pmos' : 'nmos', props: { model } }],
  };
}

/** What a transistor switches sits at this leg. */
const loadLeg = (c: Case): string => (c.part.type.endsWith('mos') ? 'D' : 'C');

/** What flows through a transistor and heats it, against what it can take. */
const strain =
  (c: Case, max: number): Read =>
  (t) =>
    Math.max(Math.abs(t.amps(c.id, loadLeg(c))) / max, t.heatLoad(c.id));

/** Something in front of a base that lets in far too much (and at the collector, if need be). */
function baseResistor(c: Case, icmax: number): { fix: string; actions?: FixAction[] } {
  const r = c.resistor((t) => Math.abs(t.amps(c.id, 'B')) / 0.01, {
    leg: c.leg('B'),
    swap: resistorAt(c, 'B'),
  });
  if (!r) return { fix: 'Put a resistor in front of its base (1 kΩ is a good start).' };
  const fix = `${c.advise(r, 'in front of its base')}.`;
  // With its base in order, what goes from collector to emitter can still be too much for it.
  const set = [c.fitted(r, c.leg('B'))];
  const load = strain(c, icmax);
  if (!c.still(load, set)) return { fix, actions: [c.fit(r)] };
  const more = c.resistor((t) => load(t) / 0.7, {
    leg: c.leg('C'),
    swap: resistorAt(c, 'C') ?? resistorAt(c, 'E'),
    with: set,
  });
  if (!more)
    return {
      fix: `${fix} Something has to hold back the current at its collector as well.`,
      actions: [c.fit(r)],
    };
  const both =
    r.swap && more.swap ? [c.fit(r, [c.swapped(more)], `${more.swap.label} to ${ohm(more.ohms)}`)] : null;
  return {
    fix: `${fix} ${c.advise(more, 'at its collector')} as well: nothing else holds the current back there.`,
    // What has to be wired up comes first: a new transistor is no use before that.
    actions:
      both ?? [c.fit(r), c.fit(more)].sort((a, b) => Number(b.kind === 'place') - Number(a.kind === 'place')),
  };
}

/** For a transistor with nothing to switch: just wire from the battery to it and back. */
const nothingElse = (c: Case): string =>
  culprits(c).path.length
    ? ''
    : ` Apart from ${c.name}, there ${c.say('was', 'is')} only wire in the way of the current.`;

/** What such a transistor needs. */
function somethingElse(c: Case, max: number): { fix: string; actions?: FixAction[] } {
  const leg = loadLeg(c);
  const load = strain(c, max);
  const r = c.resistor((t) => load(t) / 0.7, { leg: c.leg(leg), swap: null });
  return {
    fix: `Put the part it has to switch at its ${leg === 'D' ? 'drain' : 'collector'}${r ? `, or at least ${c.extra(r)}` : ''}: something has to hold the current back.`,
    ...(r ? { actions: [c.fit(r)] } : {}),
  };
}

const bjt: Explain = (c, code) => {
  const model = String(c.part.props.model);
  const m = BJTS[model]!;
  const amps = f(c, 'amps');
  const over = code === 'transistor-overloaded' || amps > m.icmax * 1.05;
  const nl = c.scene.netlist;

  if (f(c, 'base') > 0.05 && f(c, 'base') > amps / 5)
    return {
      title: hot(c),
      detail: `${A(f(c, 'base'))} ${c.say('rushed', 'flows')} into its base, where a few milliamps are plenty. To the current, the base is just a diode: nothing inside holds it back.`,
      ...baseResistor(c, m.icmax),
    };

  const alone = nothingElse(c);
  const detail = over
    ? `${A(amps)} ${c.say('went', 'flows')} through it, and ${an(model)} is made for ${A(m.icmax)} at most.${alone}${c.broken ? ` ${damageText(c.part.type, 'short')}` : ''}`
    : `It ${c.say('was', 'is')} only half switched on: ${V(f(c, 'volts'))} ${c.say('was', 'is')} left across it while ${A(amps)} ${c.say('flowed', 'flows')}. That makes ${W(f(c, 'watts'))} of heat, and it can get rid of about ${W(m.pmax)}.${outlook(c)}${alone}`;
  const title = over ? c.say(`${c.name} burned out`, `${c.name} carries too much current`) : hot(c);
  if (alone) {
    // Its base may be next: with nothing at the collector, does that let in too much as well?
    const open = [{ part: c.id, leg: c.leg('C'), series: 10e6 }];
    const flooded = c.still((t) => Math.abs(t.amps(c.id, 'B')) / 0.05, open);
    return { title, detail, ...(flooded ? baseResistor(c, m.icmax) : somethingElse(c, m.icmax)) };
  }

  // More base current, a sturdier model with the same legs, or both.
  const rb = busiest(nl, c.scene.moment.amps, c.part, c.leg('B'), ['resistor']);
  const present = rb ? (rb.props.ohms as number) : 0;
  const models = Object.entries(BJTS)
    .filter(([, q]) => q.polarity === m.polarity && q.pinout.join() === m.pinout.join())
    .sort(([a], [b]) => Number(b === model) - Number(a === model));
  for (const [other, q] of models) {
    const t = c.scene.try([{ part: c.id, props: { model: other } }]);
    const values = rb ? [present, ...eValues(220, present * 0.99).reverse()] : [0];
    for (const ohms of values) {
      if (rb) t.set(rb.id, { ohms });
      if (!t.settle() || t.heatLoad(c.id) > 0.7) continue;
      if (Math.abs(t.amps(c.id, 'C')) > q.icmax || Math.abs(t.amps(c.id, 'B')) > 0.05) continue;
      const swap = other !== model;
      const drive = rb && ohms !== present;
      if (!swap && !drive) continue;
      const steps: string[] = [];
      if (swap) steps.push(`Use a ${other}: the legs are the same, and it is made for up to ${A(q.icmax)}.`);
      if (drive)
        steps.push(
          `Change ${rb.label} to ${ohm(ohms)}${swap ? ' too' : ''}: then its base gets enough current to switch it fully on, and hardly any voltage is left across it.`,
        );
      return {
        title,
        detail,
        fix: steps.join(' '),
        actions: [
          c.change(
            [
              ...(swap ? [`Change ${c.name} to a ${other}`] : []),
              ...(drive ? [`${swap ? '' : 'Change '}${rb.label} to ${ohm(ohms)}`] : []),
            ].join(' and '),
            [
              ...(swap ? [{ part: c.id, props: { model: other } }] : []),
              ...(drive ? [{ part: rb.id, props: { ohms } }] : []),
            ],
          ),
        ],
      };
    }
  }
  const big = bigMosfet(c.part.type);
  return { title, detail, fix: big.advice, actions: big.actions };
};

const mosfet: Explain = (c, code) => {
  const model = String(c.part.props.model);
  const m = MOSFETS[model]!;
  const amps = f(c, 'amps');
  const over = code === 'transistor-overloaded' || amps > m.idmax * 1.05;
  const title = over ? c.say(`${c.name} burned out`, `${c.name} carries too much current`) : hot(c);
  const much = `${A(amps)} ${c.say('went', 'flows')} through it, and ${an(model)} is made for ${A(m.idmax)} at most.`;
  const heat = `${V(f(c, 'volts'))} ${c.say('was', 'is')} left across it while ${A(amps)} ${c.say('flowed', 'flows')}. That makes ${W(f(c, 'watts'))} of heat, and it can get rid of about ${W(m.pmax)}.${outlook(c)}`;
  const alone = nothingElse(c);
  if (f(c, 'reverse')) {
    const p = m.polarity === 'p';
    const way =
      `${c.say('came', 'comes')} in at its ${p ? 'drain' : 'source'} and ${c.say('went', 'goes')} out at its ${p ? 'source' : 'drain'}. ` +
      'That way round a MOSFET is just a diode, whatever its gate does';
    const mild = code === 'backwards';
    // When it suffers from that, there is another warning that says so.
    if (mild && (amps > m.idmax || f(c, 'watts') > m.pmax)) return null;
    return {
      title: mild ? `${c.name} is in backwards` : title,
      detail: mild
        ? `Current ${way}, so it can't switch anything off.`
        : `It ${c.say('was', 'is')} in backwards: the current ${way}${over ? `. ${much}` : `: ${heat}`}`,
      fix: `Swap its drain and its source. The source of ${p ? 'a P-channel' : 'an N-channel'} MOSFET goes on the ${p ? '+' : '−'} side, and what it switches goes on its drain.`,
    };
  }
  if (over) {
    const big = bigMosfet(c.part.type);
    const small = m.idmax < 1;
    const detail = `${much}${alone}${c.broken ? ` ${damageText(c.part.type, 'short')}` : ''}`;
    if (alone) return { title, detail, ...somethingElse(c, m.idmax) };
    return {
      title,
      detail,
      fix: small ? big.advice : 'Let less current through it: put more resistance in series with the load.',
      ...(small ? { actions: big.actions } : {}),
    };
  }
  if (alone)
    return {
      title,
      detail: `It ${c.say('was', 'is')} only half switched on: ${heat}${alone}`,
      ...somethingElse(c, m.idmax),
    };
  return {
    title,
    detail: `It ${c.say('was', 'is')} only half switched on: ${heat}`,
    fix: `Give its gate more voltage. It ${c.say('got', 'gets')} ${V(f(c, 'gate'))}, and it only starts to switch on at ${V(m.vth)}: aim for ${V(m.vth + 3)} or more.`,
  };
};

/** A diode across a coil gives its current somewhere to go when it is switched off. */
const catchKick = (coil: CompiledPart | null | undefined): { fix: string; actions: FixAction[] } => ({
  fix: `Put a 1N4001 diode across ${coil ? `${coil.label}'s coil` : 'the coil'}, in backwards (stripe towards the + side). It gives the current a way round.`,
  actions: [{ kind: 'place', label: 'Get a 1N4001 diode', type: 'diode', props: { model: '1N4001' } }],
});

const spikes: Explain = (c) => {
  const fet = c.part.type.endsWith('mos');
  const leg = c.leg(fet ? 'D' : 'C');
  const nl = c.scene.netlist;
  const coil =
    busiest(nl, c.scene.moment.amps, c.part, leg, COILS) ??
    inSeries(nl, c.part, leg).find((p) => COILS.includes(p.type)) ??
    busiest(nl, c.scene.moment.amps, c.part, c.leg(fet ? 'S' : 'E'), COILS);
  const who = coil ? coil.label : 'A coil';
  const wears = f(c, 'wears') || c.broken;
  return {
    ...(wears ? {} : { severity: 'info' as const }),
    title: c.say(
      `${c.name} was killed by voltage spikes`,
      `${coil ? `${coil.label} sends` : 'A coil sends'} voltage spikes into ${c.name}`,
    ),
    detail:
      `The current in a coil can't stop at once. Every time ${c.name} switches off, ${who} pushes the voltage up to ${V(f(c, 'volts'))} to keep it going` +
      c.say(
        `, and that broke ${c.name} down.`,
        wears
          ? `, and that wears ${c.name} out until it breaks.`
          : `. ${c.name} is built to take that, but other parts may not be.`,
      ),
    ...catchKick(coil),
  };
};

const gate: Explain = (c) => {
  const actions: FixAction[] = [
    { kind: 'place', label: 'Get a 12 V Zener diode', type: 'zener', props: { volts: 12 } },
    { kind: 'place', label: 'Get a 1 kΩ resistor', type: 'resistor', props: { ohms: 1000 } },
  ];
  const p = c.part.type === 'pmos';
  const rated = f(c, 'rated');
  return {
    title: c.say(`${c.name}'s gate is punctured`, `${c.name}'s gate gets too many volts`),
    detail:
      `${V(f(c, 'volts'))} ${c.say('was', 'is')} between its gate and its source, and ${an(String(c.part.props.model))} takes ${V(rated)} at most. ` +
      c.say(
        'The insulation under the gate is far thinner than a hair, and a spark went through it.',
        'The insulation under the gate is far thinner than a hair: a spark can go through it at any moment.',
      ),
    fix: `Put a 12 V Zener diode between its gate and its source, with the stripe on the ${p ? 'source' : 'gate'}, and a 1 kΩ resistor in front of the gate: nothing above 12 V gets through.`,
    actions,
  };
};

const transistor: Explain = (c, code) => {
  const fet = c.part.type.endsWith('mos');
  // Switching LEDs with nothing to hold their current back: that is what needs fixing.
  const leg = c.leg(fet ? 'D' : 'C');
  const path = inSeries(c.scene.netlist, c.part, leg);
  const leds = path.filter(isLed);
  if (leds.length && f(c, 'amps') > LED_MAX_CURRENT) {
    const swap = path.find((p) => p.type === 'resistor') ?? null;
    const r = c.resistor(ledCurrent(leds[0]!.id), { leg, swap });
    const rated = fet ? MOSFETS[String(c.part.props.model)]!.idmax : BJTS[String(c.part.props.model)]!.icmax;
    if (r)
      return {
        title: c.say(`${c.name} burned out`, `${c.name} carries too much current`),
        detail:
          `${A(f(c, 'amps'))} ${c.say('went', 'flows')} through it, and ${an(String(c.part.props.model))} is made for ${A(rated)} at most. ` +
          `It is the same current that goes through ${list(leds.map((p) => p.label))}, and hardly anything holds it back.`,
        fix: ledResistor(c, r, leds),
        actions: [c.fit(r)],
      };
  }
  return (fet ? mosfet : bjt)(c, code);
};

// ------------------------------------------------------------------ capacitors

/** The voltage ratings electrolytics come in. */
const CAP_VOLTS = [6.3, 10, 16, 25, 50];

/** The next rating up that has something to spare, if it needs one. */
const higherThan = (rated: number, volts: number): number | undefined =>
  volts > rated ? CAP_VOLTS.find((v) => v >= volts * 1.25) : undefined;

const BOILS = 'lets current through, and boils the liquid inside';

/** An electrolytic on a wave: however it sits, it is the wrong way round half of the time. */
const onWaves = (c: Case, source: CompiledPart): Explanation => {
  // A wave of the same size that stays on one side of 0 V, as far as the generator can.
  const vpp = Math.min(Number(source.props.vpp), GENERATOR.peak);
  const lifted = [vpp / 2, -vpp / 2]
    .map((offset) => ({ vpp, offset }))
    .find((props) => Math.min(...swing(c, source.id, '+', '-', props)) > -0.1);
  const most = lifted ? Math.max(...swing(c, source.id, '+', '-', lifted)) : 0;
  const volts = higherThan(f(c, 'rated'), most);
  const between = lifted && (lifted.offset > 0 ? `from 0 to ${V(vpp)}` : `from ${V(-vpp)} to 0`);
  return {
    title: c.say(`${c.name} popped`, `${c.name} is in backwards half of the time`),
    detail:
      `${source.label} pushes now one way and now the other${c.say('', `, and just now ${V(f(c, 'volts'))} are the wrong way across it`)}. ` +
      `The film of insulation in an electrolytic only holds one way round. Backwards it breaks down, ${BOILS}${c.say(' until the top bursts.', '.')}`,
    fix:
      `Turning it round won't help. To make something steady out of the waves, put a bridge rectifier in front of it: its + stays +, whichever way ${source.label} pushes. ` +
      `If the waves are a signal, ${between ? `let ${source.label} go ${between}, or ` : ''}use a ceramic capacitor: those work either way round.`,
    actions: [
      { kind: 'place', label: 'Get a bridge rectifier', type: 'bridge', props: {} },
      ...(lifted
        ? [
            c.change(`Let ${source.label} go ${between}`, [
              { part: source.id, props: lifted },
              ...(volts ? [{ part: c.id, props: { volts } }] : []),
            ]),
          ]
        : []),
    ],
  };
};

const electrolytic: Explain = (c) => {
  const volts = f(c, 'volts');
  const rated = f(c, 'rated');
  const wrong = f(c, 'wrong') === 1;
  const source = wrong ? swinging(c, '+', '-') : undefined;
  if (source) return onWaves(c, source);
  // What it would get the right way round, once everything has settled.
  const t = c.scene.try(wrong ? [{ part: c.id, flip: true }] : []);
  const gets = t.settle() ? Math.max(volts, t.volts(c.id, '+', '-')) : volts;
  const higher = higherThan(rated, gets);
  const actions: FixAction[] = [];
  const label = [
    ...(wrong ? [`Turn ${c.name} round`] : []),
    ...(higher ? [`${wrong ? 'make it' : `Change ${c.name} to`} ${higher} V`] : []),
  ].join(' and ');
  if (label)
    actions.push(
      c.change(label, [
        { part: c.id, ...(wrong ? { flip: true } : {}), ...(higher ? { props: { volts: higher } } : {}) },
      ]),
    );
  return {
    title: c.say(`${c.name} popped`, wrong ? `${c.name} is in backwards` : `${c.name} gets too many volts`),
    detail: wrong
      ? `It ${c.say('was', 'is')} in backwards, with ${V(volts)} the wrong way across it. The film of insulation in an electrolytic only holds one way round. Backwards it breaks down, ${BOILS}${c.say(' until the top bursts.', '.')}`
      : `It ${c.say('got', 'gets')} ${V(volts)}, and it is made for ${V(rated)}. ${
          c.broken || volts > rated * 1.25
            ? `Its film of insulation breaks down, ${BOILS}${c.say(' until the top bursts.', '.')}`
            : 'A little more and its film of insulation gives way.'
        }`,
    fix:
      [
        ...(wrong
          ? [
              'Turn it round: the stripe on the can marks its − leg, which belongs on the side with the lower voltage.',
            ]
          : []),
        ...(higher
          ? [
              `Use one rated for ${higher} V or more${wrong ? ' as well' : ''}: a little to spare keeps it healthy.`,
            ]
          : []),
      ].join(' ') || 'Give it a lower voltage.',
    ...(actions.length ? { actions } : {}),
  };
};

const ceramic: Explain = (c) => {
  const volts = f(c, 'volts');
  const rated = f(c, 'rated');
  const higher = [16, 25, 50, 100, 200, 500, 1000].find((v) => v >= volts * 1.25);
  const title = c.say(`${c.name} broke down`, `${c.name} gets too many volts`);
  const spark = `It ${c.say('got', 'gets')} ${V(volts)}, and it is made for ${V(rated)}. ${c.say('A spark went through the insulation between its plates and left it shorted.', 'The insulation between its plates can only hold back so much.')}`;
  const coil = coilAcross(c);
  if (coil && volts > 50)
    return {
      title,
      detail: `${spark} Those volts came from ${coil.label}: the current in a coil can't stop at once, and it pushes as hard as it takes to keep going.`,
      ...catchKick(coil),
    };
  return {
    title,
    detail: spark,
    fix: higher ? `Use one rated for ${higher} V or more.` : 'Give it a lower voltage.',
    ...(higher
      ? { actions: [c.change(`Change ${c.name} to ${higher} V`, [{ part: c.id, props: { volts: higher } }])] }
      : {}),
  };
};

const capacitor: Explain = (c, code) => (c.part.type === 'electrolytic' ? electrolytic : ceramic)(c, code);

// ------------------------------------------------------------------ things that move and glow

const bulb: Explain = (c) => {
  const volts = f(c, 'volts');
  const rated = f(c, 'rated');
  const over: Read = (t) => Math.abs(t.volts(c.id, 'a', 'b'));
  // Another bulb that would get close to the voltage it is made for (and not far more on the way).
  const kinds = Object.entries(BULBS)
    .filter(([kind]) => kind !== c.part.props.kind)
    .map(([kind, m]) => {
      const t = c.scene.try([{ part: c.id, props: { kind } }]);
      t.preheat(c.id);
      const volts = Math.max(t.now() ? over(t) : Infinity, t.settle() ? over(t) : Infinity);
      return { kind, m, ratio: volts / m.volts };
    })
    .filter((k) => k.ratio <= 1.1 && k.ratio > 0.6)
    .sort((a, b) => b.ratio - a.ratio);
  const best = kinds[0];
  const r = c.resistor((t) => over(t) / rated);
  const actions: FixAction[] = [];
  if (best)
    actions.push(
      c.change(`Change ${c.name} to ${best.m.volts} V`, [{ part: c.id, props: { kind: best.kind } }]),
    );
  if (r) actions.push(c.fit(r));
  const drop = r ? c.advise(r) : '';
  return {
    title: c.say(`${c.name} burned out`, `${c.name} is too bright to last`),
    detail: `It ${c.say('got', 'gets')} ${V(volts)}, and it is a ${V(rated)} bulb. Its filament ${c.say('ran far hotter than it was built for and snapped.', 'runs far hotter than it was built for.')}`,
    fix: best
      ? `Use a ${best.m.volts} V bulb${best.ratio < 0.9 ? ' (it glows a little softer here)' : ''}${r ? `, or ${drop[0]!.toLowerCase()}${drop.slice(1)} to use up the extra volts` : ''}.`
      : r
        ? `${drop} to use up the extra volts.`
        : 'Give it a lower voltage.',
    actions,
  };
};

const motor: Explain = (c) => {
  const load = f(c, 'load');
  const actions: FixAction[] = [];
  const tips: string[] = [];
  const copes = (...changes: Change[]): boolean => {
    const t = c.scene.try(changes);
    return t.run(1.5) && t.heatLoad(c.id) <= 0.8;
  };
  if (load > 0) {
    // The heaviest load it can keep turning for good.
    const ok = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0].find(
      (l) => l < load && copes({ part: c.id, props: { load: l } }),
    );
    if (ok !== undefined) {
      tips.push(ok > 0 ? `Ease the load to ${Math.round(ok * 100)} % or less.` : 'Let it spin freely.');
      actions.push(
        c.change(`Ease ${c.name}'s load to ${Math.round(ok * 100)} %`, [{ part: c.id, props: { load: ok } }]),
      );
    }
  }
  const [supply, another] = c.scene.netlist.parts.filter((p) => p.type === 'battery');
  if (supply && !another && f(c, 'volts') > MOTOR.volts * 1.4) {
    const swap = { part: supply.id, props: { kind: 'aa2', charge: 1 } };
    if (copes(swap)) {
      const name = BATTERIES[String(supply.props.kind)]!.name;
      tips.push(`It is a ${V(MOTOR.volts)} motor: two AA cells suit it better than ${an(name)}.`);
      actions.push(c.change(`Change ${supply.label} to 2 × AA`, [swap]));
    }
  }
  const bench = c.scene.netlist.parts.find((p) => p.type === 'supply');
  if (bench && !supply && f(c, 'volts') > MOTOR.volts * 1.4) {
    const down = { part: bench.id, props: { volts: MOTOR.volts } };
    if (copes(down)) {
      tips.push(`It is a ${V(MOTOR.volts)} motor: turn ${bench.label} down.`);
      actions.push(c.change(`Set ${bench.label} to ${V(MOTOR.volts)}`, [down]));
    }
  }
  return {
    title: hot(c),
    detail:
      `${load > 0.05 ? `Its shaft ${c.say('was', 'is')} being held back (load ${Math.round(load * 100)} %). ` : ''}` +
      `A spinning motor pushes back against the current; a slow one can't, so ${A(f(c, 'amps'))} ${c.say('went', 'goes')} through its windings and ${c.say('made', 'makes')} ${W(f(c, 'watts'))} of heat.${outlook(c)}`,
    fix: tips.join(' ') || 'Give it less to do, or a lower voltage.',
    ...(actions.length ? { actions } : {}),
  };
};

/** The relay whose coil suits the voltage it would get here. */
function rightRelay(c: Case): { key: string; volts: number } | undefined {
  return Object.entries(RELAYS)
    .map(([key, m]) => {
      const t = c.scene.try([{ part: c.id, props: { volts: key } }]);
      const got = t.settle() ? Math.abs(t.volts(c.id, 'c1', 'c2')) / m.volts : 0;
      return { key, volts: m.volts, off: Math.abs(Math.log(got || 1e-9)), got };
    })
    .filter((r) => r.got > 0.8 && r.got < 1.25 && r.key !== c.part.props.volts)
    .sort((a, b) => a.off - b.off)[0];
}

const relay: Explain = (c) => {
  const rated = f(c, 'rated');
  const m = RELAYS[String(c.part.props.volts)]!;
  const right = rightRelay(c);
  const r = right ? null : c.resistor((t) => t.volts(c.id, 'c1', 'c2') / rated, { leg: c.leg('c1') });
  return {
    title: c.say(`${c.name}'s coil burned out`, `${c.name}'s coil is overheating`),
    detail: `It is a ${V(rated)} relay, and its coil ${c.say('got', 'gets')} ${V(f(c, 'volts'))}. That makes ${W(f(c, 'watts'))} of heat instead of ${W(rated ** 2 / m.ohms)}.${outlook(c)}`,
    fix: right
      ? `Use a ${right.volts} V relay.`
      : r
        ? `${c.advise(r, 'in series with its coil')}.`
        : 'Give its coil a lower voltage.',
    ...(right
      ? {
          actions: [
            c.change(`Change ${c.name} to ${right.volts} V`, [{ part: c.id, props: { volts: right.key } }]),
          ],
        }
      : r
        ? { actions: [c.fit(r)] }
        : {}),
  };
};

const relayWeak: Explain = (c) => {
  const rated = f(c, 'rated');
  const need = (0.75 * rated) / RELAYS[String(c.part.props.volts)]!.ohms;
  const right = rightRelay(c);
  return {
    title: `${c.name} doesn't get enough to switch`,
    detail: `It is a ${V(rated)} relay and its coil gets ${V(f(c, 'volts'))}: ${A(f(c, 'amps'))}, and it needs ${A(need)} to pull its contacts over.`,
    fix: right ? `Use a ${right.volts} V relay.` : 'Give its coil more voltage.',
    ...(right
      ? {
          actions: [
            c.change(`Change ${c.name} to ${right.volts} V`, [{ part: c.id, props: { volts: right.key } }]),
          ],
        }
      : {}),
  };
};

// ------------------------------------------------------------------ power

/** Who the current went through, apart from switches and the like. */
function culprits(c: Case): {
  path: CompiledPart[];
  shorts: CompiledPart[];
  meter: CompiledPart | undefined;
} {
  const { netlist, moment } = c.scene;
  const round = followCurrent(netlist, moment.amps, c.part);
  const melted = netlist.parts.filter((p) => damageOf(p.type, p.props) === 'short');
  const inPath = melted.filter((p) => round.includes(p));
  return {
    path: round.filter((p) => !THROUGH.has(p.type)),
    meter: round.find((p) => p.type === 'meter'),
    // Two that melted side by side share the current: replacing one is no use.
    shorts: melted.filter((p) => inPath.some((q) => q === p || sideBySide(moment.amps, p, q))),
  };
}

const names = (parts: CompiledPart[]): string => list(parts.map((p) => p.label));

/** What to say when nothing holds the current back: there is a shortcut, or a meter that is one. */
const shortcut = (meter: CompiledPart | undefined): { why: string; fix: string } =>
  meter
    ? {
        why: `It goes straight through ${meter.label}. To measure a current a multimeter lets everything through, so it is no more than a piece of wire here: that is a short circuit.`,
        fix: `Put ${meter.label} in line with a part instead of across the power. To measure volts, use its VΩmA jack and turn the dial to volts.`,
      }
    : {
        why: 'Nothing but wire is in the way of the current: that is a short circuit.',
        fix: 'Find the shortcut and put a part in the way.',
      };

/** "D1 is broken inside and lets the current straight through". */
const melted = (parts: CompiledPart[]): string =>
  `${names(parts)} ${parts.length > 1 ? 'are' : 'is'} broken inside and ${parts.length > 1 ? 'let' : 'lets'} the current straight through`;

const sameWay = (parts: CompiledPart[]): string =>
  `${parts.length > 1 ? 'new ones' : 'a new one'} would go the same way`;

/** The broken parts in working order, to try out what would happen then. */
const mending = (parts: CompiledPart[]): Change[] =>
  parts.map((p) => ({ part: p.id, props: damageProps(p.type, '') }));

/** The changes behind a button, as something to try out. */
const trying = (c: Case, changes: PartChange[]): Change[] =>
  changes.flatMap((q): Change[] => [
    ...(q.flip ? [{ part: q.part, flip: true as const }] : []),
    { part: q.part, props: { ...damageProps(c.scene.part(q.part).type, ''), ...q.props } },
  ]);

/** What is left to do once the cause is dealt with: for a button, and in words. */
interface Rest {
  changes: PartChange[];
  label: string;
  words: string;
}

/** What would go wrong next if the broken parts were simply replaced, and the cure for that. */
interface Sequel {
  /** Who it would happen to. */
  who: string;
  detail: string;
  /** The cure, and the replacing after it. */
  fix: string;
  actions: FixAction[];
}

function sequel(h: Harm, rest: (done: PartChange[]) => Rest): Sequel | null {
  const c = new Case(h.sim, h.moment, h.part, h.facts, false);
  const d = explain(c, h.code);
  if (!d?.fix) return null;
  const who = names((d.parts ?? [h.part]).map((id) => c.scene.part(id)));
  const actions = d.actions ?? [];
  const first = actions.find((a) => a.kind === 'change');
  const left = rest(first?.changes ?? []);
  return {
    who,
    detail: d.detail,
    fix: left.changes.length ? `See to ${who} first. ${d.fix} Then ${left.words}.` : d.fix,
    actions: actions.map((a) => {
      if (a.kind !== 'change') return a;
      const { label, changes } = rest(a.changes);
      if (!changes.length) return a;
      return { ...a, label: `${a.label} and ${label}`, changes: [...a.changes, ...changes] };
    }),
  };
}

/** So big that it never blows: to see what the rest of the circuit would do. */
const NEVER = 1e6;

const fuse: Explain = (c) => {
  const amps = f(c, 'amps');
  const own = c.part.props.amps as number;
  const { path, shorts } = culprits(c);
  const blew = (why: string, fix: string, actions: FixAction[] = []): Explanation => ({
    severity: 'warning',
    title: `${c.name} blew`,
    detail: `${A(amps)} flowed through a ${own} A fuse until its wire melted. That is its job${why}`,
    fix,
    ...(actions.length ? { actions } : {}),
  });
  const saved = ': it broke the circuit before anything else got hurt.';
  if (!path.length)
    return blew(
      `${saved} Nothing but wire was in the way of the current: that is a short circuit.`,
      'Find the shortcut, put a part in the way, then replace the fuse.',
    );

  // Everything in order again, and a fuse of any size: who can't take what would flow then?
  const mended = mending(shorts);
  const trial = (props: Props, changes: Change[] = [], cold = false) =>
    c.scene.try([...mended, ...changes, { part: c.id, props }], cold);
  // (Not who would break with the power cut off here as well, nor another fuse.)
  const spare = new Set(
    c.scene.netlist.parts.filter((p) => p.type === 'fuse' && p !== c.part).map((p) => p.id),
  );
  const cut = trial(damageProps('fuse', 'burnt'));
  for (let h = cut.harm(spare); h; h = cut.harm(spare)) spare.add(h.part);
  const solid = trial({ amps: NEVER });
  const hurt = solid.harm(spare);
  /** Whether a fuse of that size holds with some more changes made: now, and when it is switched on. */
  const holds = (size: number, changes: Change[] = []): boolean =>
    [false, true].every((cold) => {
      const t = trial({ amps: size }, changes, cold);
      return !t.harm(spare) && Math.abs(t.amps(c.id, 'a')) <= size;
    });
  const sizes = FUSES.map((q) => q.amps).filter((q) => q >= own);
  /** Replace what broke, and the fuse (by a bigger one, if it takes that). */
  const replace = (done: PartChange[], size = own): Rest => {
    const others = shorts.filter((p) => !done.some((q) => q.part === p.id));
    const bigger = size > own;
    const same = [...others, ...(bigger ? [] : [c.part])];
    const steps = (fit: string) =>
      [...(same.length ? [`replace ${names(same)}`] : []), ...(bigger ? [fit] : [])].join(' and ');
    return {
      changes: [
        ...others.map((p) => ({ part: p.id })),
        { part: c.id, ...(bigger ? { props: { amps: size } } : {}) },
      ],
      label: steps(`change ${c.name} to ${size} A`),
      words: steps(`use a ${size} A fuse: more than ${own} A goes through it even then`),
    };
  };
  const next =
    hurt &&
    sequel(hurt, (done) => replace(done, done.length ? sizes.find((q) => holds(q, trying(c, done))) : own));
  if (next) {
    const again = shorts.some((p) => p.id === hurt.part);
    return blew(
      shorts.length
        ? `. ${melted(shorts)}, and ${again ? sameWay(shorts) : `after that ${next.who} would be next`}. ${next.detail}`
        : `: a bigger one would only let ${next.who} break. ${next.detail}`,
      next.fix,
      next.actions,
    );
  }

  // They all can, so it is a matter of size (or, if something broken let through too much, not even that).
  const size = sizes.find((q) => (q > own || shorts.length) && holds(q));
  if (shorts.length) {
    const { label, changes } = replace([], size);
    return blew(
      `. ${melted(shorts)}.`,
      size === own
        ? `Replace ${names(shorts)} first, then the fuse.`
        : size
          ? `Replace ${names(shorts)}, and use a ${size} A fuse: more than ${own} A goes through it even then.`
          : `Replace ${names(shorts)} and put more resistance in the way, then replace the fuse.`,
      size ? [{ kind: 'change', label: label[0]!.toUpperCase() + label.slice(1), changes }] : [],
    );
  }
  const through = `${saved} The current went through ${list(path.map(named))}.`;
  return size
    ? blew(
        through,
        `If that much is what you want, use a ${size} A fuse. If not, put more resistance in the way.`,
        [c.change(`Change ${c.name} to ${size} A`, [{ part: c.id, props: { amps: size } }])],
      )
    : blew(through, 'Put more resistance in the way, then replace the fuse.');
};

const overloaded: Explain = (c) => {
  // A plain short across the battery has its own, clearer message (see ../netlist).
  if (c.part.legs[0]!.net === c.part.legs[1]!.net) return null;
  const { path, shorts, meter } = culprits(c);
  const minutes = f(c, 'minutes');
  const last =
    minutes < 90 ? `${Math.max(1, Math.round(minutes))} minutes` : `${Math.round(minutes / 60)} hours`;
  const many = path.length > 1;
  // A new one is no use if it would go the same way.
  const others = new Set(c.scene.netlist.parts.filter((p) => !shorts.includes(p)).map((p) => p.id));
  const again = shorts.length ? c.scene.try(mending(shorts)).harm(others) : null;
  const next =
    again &&
    sequel(again, (done) => {
      const rest = shorts.filter((p) => !done.some((q) => q.part === p.id));
      const label = `replace ${names(rest)}`;
      return { changes: rest.map((p) => ({ part: p.id })), label, words: label };
    });
  const why = !path.length
    ? shortcut(meter).why
    : !shorts.length
      ? `Most of it goes through ${list(path.map(named))}, which hardly ${many ? 'hold' : 'holds'} it back.`
      : `${melted(shorts)}${next ? `, and ${sameWay(shorts)}. ${next.detail}` : '.'}`;
  const replace: FixAction = {
    kind: 'change',
    label: `Replace ${names(shorts)}`,
    changes: shorts.map((p) => ({ part: p.id })),
  };
  return {
    title: `${c.name} is overloaded`,
    detail:
      `${A(f(c, 'amps'))} is rushing out of it. A battery resists current a little itself (${ohm(Number(f(c, 'ohms').toPrecision(2)))} here), ` +
      `so more than half of its ${V(f(c, 'emf'))} is lost inside it as heat, and it will be flat in ${last}. ${why}`,
    ...(!path.length
      ? { fix: shortcut(meter).fix }
      : !shorts.length
        ? { fix: 'Put more resistance in the way.' }
        : next
          ? { fix: next.fix, actions: next.actions }
          : { fix: `Replace ${names(shorts)}.`, actions: [replace] }),
  };
};

/** The limits people would set a bench supply to (A). */
const LIMITS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 1.5, 2, SUPPLY.amps];

const limiting: Explain = (c) => {
  // A plain short across it has its own message (see ../netlist).
  if (c.part.legs[0]!.net === c.part.legs[1]!.net) return null;
  const limit = f(c, 'limit');
  const { path, shorts, meter } = culprits(c);
  const told = {
    severity: 'info' as const,
    title: `${c.name} is holding the current back`,
    detail:
      `The circuit wants more than the ${A(limit)} it is set to, so it only gives ${V(f(c, 'volts'))} instead of ${V(f(c, 'set'))}. ` +
      (!path.length
        ? shortcut(meter).why
        : shorts.length
          ? `${melted(shorts)}.`
          : `Most of it goes through ${list(path.map(named))}.`),
  };
  if (!path.length) return { ...told, fix: shortcut(meter).fix };
  if (shorts.length)
    return {
      ...told,
      fix: `Replace ${names(shorts)}, after dealing with what broke ${shorts.length > 1 ? 'them' : 'it'}.`,
    };
  // With the limit out of the way: who would get hurt, and if nobody, how much is it?
  const open = c.scene.try([{ part: c.id, props: { limit: SUPPLY.amps } }]);
  const hurt = open.harm();
  const next = hurt && sequel(hurt, () => ({ changes: [], label: '', words: '' }));
  if (next)
    return {
      ...told,
      detail: `${told.detail} That is just as well: more would break ${next.who}. ${next.detail}`,
      fix: next.fix,
      actions: next.actions,
    };
  const enough = LIMITS.find((amps) => {
    if (amps <= limit) return false;
    const t = c.scene.try([{ part: c.id, props: { limit: amps } }]);
    return t.settle() && Math.abs(t.amps(c.id, '+')) < 0.95 * amps;
  });
  return {
    ...told,
    ...(enough
      ? {
          fix: `Set its limit to ${A(enough)} if that much is what you want. If not, put more resistance in the way.`,
          actions: [
            c.change(`Set ${c.name}'s limit to ${A(enough)}`, [{ part: c.id, props: { limit: enough } }]),
          ],
        }
      : { fix: 'Put more resistance in the way.' }),
  };
};

const flat: Explain = (c) => {
  const charge = c.part.props.charge as number;
  return {
    severity: 'info',
    title: `${c.name} is nearly flat`,
    detail: `It has ${Math.round(f(c, 'soc') * 100)} % of its charge left, so it only pushes with ${V(f(c, 'emf'))} instead of ${V(BATTERIES[String(c.part.props.kind)]!.volts)}.`,
    ...(charge < 1
      ? {
          fix: 'Put in a fresh one.',
          actions: [c.change(`Put in a fresh ${c.name}`, [{ part: c.id, props: { charge: 1 } }])],
        }
      : { fix: 'Put in a fresh one: switching the power off and on again does that.' }),
  };
};

const charging: Explain = (c) => ({
  title: `Current is flowing backwards into ${c.name}`,
  detail: `${A(f(c, 'amps'))} is being pushed into its + side by something stronger. Ordinary batteries can't be recharged: they get hot and leak.`,
  fix: 'Only join batteries side by side if they are the same kind and equally fresh, or give each one a diode so current can only flow out of it.',
});

// ------------------------------------------------------------------ putting it together

/** Too much heat, by part type. */
const HEAT: Record<string, Explain> = {
  resistor,
  pot,
  led,
  ldr,
  diode,
  zener,
  npn: transistor,
  pnp: transistor,
  nmos: transistor,
  pmos: transistor,
  inductor,
  motor,
  relay,
  buzzer,
  speaker,
  bulb,
  rgb: lights,
  display: lights,
  bridge,
  phototransistor,
  solar,
  reed,
  regulator: chip,
  opamp: chip,
  timer: chip,
  tmp36: chip,
};

/** Everything else, by code. */
const BY_CODE: Record<string, Explain> = {
  'led-overdriven': led,
  'bulb-overdriven': bulb,
  backwards,
  'cap-backwards': capacitor,
  'cap-over': capacitor,
  'cap-backwards-popped': capacitor,
  'cap-over-popped': capacitor,
  'cap-punctured': capacitor,
  'transistor-overloaded': transistor,
  'transistor-spiked': spikes,
  spikes,
  'gate-over': gate,
  'gate-punctured': gate,
  'relay-weak': relayWeak,
  'fuse-blown': fuse,
  'battery-overloaded': overloaded,
  'battery-flat': flat,
  'battery-charging': charging,
  'supply-limiting': limiting,
  'lights-backwards': lightsBackwards,
  'regulator-starved': regulatorStarved,
  'regulator-hot': regulatorHot,
  'meter-fuse': meterFuse,
  'meter-live': meterLive,
  'generator-loaded': generatorLoaded,
};

/**
 * Explain some trouble. Null when, on a closer look, it is nothing to worry about. If the
 * investigation itself fails, what broke is still reported, just without the advice.
 */
export function explain(c: Case, code: string): Diagnostic | null {
  const how = BY_CODE[code] ?? HEAT[c.part.type];
  let e: Explanation | null;
  try {
    e = how ? how(c, code) : null;
  } catch {
    e = null;
  }
  if (!e && !c.broken) return null;
  e ??= {
    title: `${c.name} broke`,
    detail: 'It was pushed too hard.',
    fix: 'Replace it, and give it less to do.',
  };
  const { severity, ...rest } = e;
  return { code, severity: severity ?? (c.broken ? 'error' : 'warning'), parts: [c.id], ...rest };
}
