/** Explanations for instruments: a multimeter used the wrong way, an overloaded signal. */
import { GENERATOR, METER } from '../parts/models';
import { f, type Explain } from './common';
import { followCurrent } from './trace';
import { A, V, list, named } from './words';

/** Parts that carry current without holding it back. */
export const THROUGH: ReadonlySet<string> = new Set([
  'switch',
  'slide',
  'button',
  'tilt',
  'reed',
  'fuse',
  'battery',
  'supply',
  'solar',
  'generator',
  'meter',
]);

export const meterFuse: Explain = (c) => {
  const amps = f(c, 'amps');
  const round = followCurrent(c.scene.netlist, c.scene.moment.amps, c.part);
  const load = round.filter((p) => !THROUGH.has(p.type));
  const source = round.find((p) => p.def.refLeg);
  const title = `The fuse in ${c.name} blew`;
  if (load.length)
    return {
      severity: 'warning',
      title,
      detail: `${A(amps)} went through it, by way of ${list(load.map(named))}. Its mA side is made for 400 mA, with a ${A(METER.fuse)} fuse behind it that melted to save the meter.`,
      fix: 'Use the 10 A jack for this one, with the dial on 10 A. Replace the fuse to measure small currents again.',
    };
  return {
    severity: 'warning',
    title,
    detail:
      `It was set to mA and connected straight across ${source?.label ?? 'something with volts of its own'}. To measure a current it lets everything through: ` +
      `inside it is hardly more than a piece of wire (${METER.milli} Ω), so ${A(amps)} rushed through. Its ${A(METER.fuse)} fuse melted to save the rest.`,
    fix: 'Turn the dial to volts before you put the leads on both sides of a battery. To measure a current, put the meter in line with a part, never across the power.',
    actions: [
      {
        kind: 'change',
        label: `Replace the fuse and turn ${c.name} to volts`,
        changes: [{ part: c.id, props: { dial: 'vdc' } }],
      },
    ],
  };
};

/** Measuring resistance while something else puts a voltage there. */
export const meterLive: Explain = (c) => {
  const t = c.scene.try([{ part: c.id, props: { dial: 'vdc' } }]);
  const volts = t.now() ? Math.abs(t.volts(c.id, 'v', 'com')) : 0;
  if (volts < 0.02) return null;
  return {
    title: `${c.name} is testing something that is under power`,
    detail:
      `There are ${V(volts)} between its leads already. To measure resistance a multimeter sends a small current of its own through the part and looks at the voltage that takes. ` +
      'With volts from somewhere else in there, the number it shows means nothing.',
    fix: 'Take the part out of the circuit, or unplug the battery, and measure it on its own. Or turn the dial to volts.',
    actions: [c.change(`Turn ${c.name} to volts`, [{ part: c.id, props: { dial: 'vdc' } }])],
  };
};

export const generatorLoaded: Explain = (c) => {
  // A plain short across it has its own message (see ../netlist).
  if (c.part.legs[0]!.net === c.part.legs[1]!.net) return null;
  const { ohms, peak } = GENERATOR;
  return {
    severity: 'info',
    title: `${c.name} can't push hard enough`,
    detail:
      `There are ${ohms} Ω inside it, so more than half of its voltage never gets out here, and even a plain wire would only get ${A(peak / ohms)} out of it. ` +
      'A function generator is made to carry a signal, not to power things.',
    fix: 'Connect it to something with more resistance, 1 kΩ or so. To move a motor or light a lamp with it, let a transistor do the heavy work and only drive that.',
  };
};
