/**
 * What happens to the charges in a part, in a sentence or two: the tooltips of the landscape.
 * They say what is going on right now, so they depend on the circuit and not only on the part.
 */
import { damageOf } from '../../engine';
import { ampsText, NO_AMPS } from '../bench/live';
import { voltsText } from '../bench/readings';
import { closedEnd, isClosed, opening, type Piece } from './pieces';

const FLOWS = 2e-6;

/** With the power off, or in general. */
const ALWAYS: Partial<Record<string, string>> = {
  battery: 'A lift: chemistry carries charges from the low side up to the high side.',
  supply: 'A lift that always stops at the height you set.',
  solar: 'A lift that runs on light.',
  generator: 'A lift that keeps going up and down.',
  resistor: 'A slope full of pegs. Charges bump their way down, and what they lose turns into heat.',
  ldr: 'A slope full of pegs. Light clears them out of the way.',
  ntc: 'A slope full of pegs. The warmer it is, the fewer there are.',
  pot: 'One long slope, with a contact that takes off whatever height it touches.',
  capacitor: 'Nothing gets across: charges gather on one plate and push as many off the other.',
  electrolytic: 'Nothing gets across: charges gather on one plate and push as many off the other.',
  inductor: 'A heavy wheel in the stream: slow to start, and just as hard to stop.',
  switch: 'A drawbridge.',
  button: 'A bridge that is only there while you hold it down.',
  slide: 'Points, as on a railway: the middle leads to one side or the other.',
  tilt: 'A bridge that a little ball makes, as long as it stands upright.',
  reed: 'A bridge that a magnet closes.',
  fuse: 'A bridge that melts under too big a crowd.',
  diode: 'A drop with a lid that only opens one way.',
  zener: 'A drop with a lid that opens one way, and gives way the other way at its own voltage.',
  led: 'A drop, one way only: what charges lose in the fall comes out as light.',
  rgb: 'Three drops to the same place, each with a light of its own colour.',
  phototransistor: 'A drop that light opens.',
  bridge: 'Four drops, laid out so that whatever comes in leaves at + and comes back at −.',
  npn: 'A sluice: a trickle at the base opens it for a stream from collector to emitter.',
  pnp: 'A sluice: a trickle out of the base opens it for a stream from emitter to collector.',
  nmos: 'A sluice that only feels how high its gate is. Nothing flows into the gate.',
  pmos: 'A sluice that only feels how far its gate is below the source. Nothing flows into the gate.',
  bulb: 'A path so narrow that charges make it white-hot while they squeeze through.',
  motor: 'A paddle wheel: the higher the charges come from, the faster it turns.',
  relay: 'A magnet on one side, the bridge that it moves on the other.',
  buzzer: 'A slope that hums while charges go down it.',
  speaker: 'A slope that moves a cone as the stream comes and goes.',
  meter: 'It only watches: how high one side is above the other, or how many charges pass.',
  scope: 'It watches how high its probes are and draws that as a line.',
  flag: 'It says how high this stretch is.',
  ground: 'This stretch is 0 V, and every other height is measured from here.',
  timer: 'It opens and closes the way at DIS when THR passes the upper dashed line or TRG the lower one.',
  opamp: 'It moves its output up while + is above −, and down while it is below.',
  regulator: 'It lets just enough through to keep its output at the same height.',
  tmp36: 'The height of its output tells the temperature.',
  display: 'Eight drops to the same place, each with a bar of light.',
};

/** What happens in a part right now. */
export function taleOf(c: Piece): string {
  const { part, on, volts, amps, r } = c;
  const always = ALWAYS[part.type] ?? '';
  const broken = damageOf(part.type, part.props);
  if (!on || broken) return always;
  const through = Math.abs(amps[0]!);
  const flows = through > FLOWS;
  const fall = Math.abs((volts[0] ?? 0) - (volts[1] ?? 0));
  const how = ampsText(through);
  const deep = voltsText(fall);
  switch (part.type) {
    case 'battery':
    case 'supply':
    case 'solar':
    case 'generator': {
      if (!flows) return `${always} Nothing goes round at the moment, so it stands still.`;
      const back = amps[0]! > 0;
      return back
        ? `Charges are being pushed backwards through it, ${how} of them${part.type === 'battery' ? ': that charges it' : ''}.`
        : `It lifts ${how} up by ${deep}.`;
    }
    case 'resistor':
    case 'ldr':
    case 'ntc':
      return flows
        ? `${how} bump their way down ${deep} and leave that behind as heat.`
        : 'Nothing flows, so both ends are at the same height. Without a stream there is no slope.';
    case 'capacitor':
    case 'electrolytic':
      return flows
        ? `Charges are ${amps[0]! > 0 === volts[0]! >= volts[1]! ? 'gathering on' : 'leaving'} its plates. They are ${deep} apart now.`
        : `Its plates are ${deep} apart and stay that way: nothing gets across.`;
    case 'inductor':
      if (!flows) return 'The wheel stands still.';
      return fall < 0.02
        ? 'The wheel turns along with the stream, and that takes no height at all.'
        : `${deep} are ${amps[0]! > 0 === volts[0]! >= volts[1]! ? 'speeding the wheel up' : 'what the wheel pushes with while it slows down'}.`;
    case 'switch':
    case 'button':
    case 'tilt':
    case 'reed':
    case 'fuse':
      return isClosed(part, r)
        ? 'The bridge is down: both sides are at the same height.'
        : fall > 0.02
          ? `The bridge is up, with ${deep} between the two sides. Nothing gets across.`
          : 'The bridge is up. Nothing gets across.';
    case 'slide':
      return `Its middle leads to the ${closedEnd(part, r) ? 'right' : 'left'} side.`;
    case 'led':
    case 'rgb':
      return flows
        ? `Charges fall ${deep} here, and what they lose comes out as light.`
        : volts[0]! < volts[1]!
          ? 'It is the wrong way round for this: the lid stays shut.'
          : 'They have to fall from high enough to push the lid open. This is not enough.';
    case 'diode':
    case 'zener':
      if (flows && amps[0]! < 0)
        return part.type === 'zener'
          ? `Its lid gives way in the other direction: ${deep}, the voltage it is made for.`
          : `${deep} the wrong way round is more than its lid can hold: it gives way.`;
      return flows
        ? `Charges push the lid open and fall ${deep}.`
        : volts[0]! < volts[1]!
          ? `It holds back ${deep}: its lid only opens the other way.`
          : 'They have to fall from high enough to push the lid open. This is not enough.';
    case 'npn':
    case 'pnp':
    case 'nmos':
    case 'pmos': {
      const o = opening(c);
      const by = /mos/.test(part.type)
        ? `its gate is ${voltsText(Math.abs(volts[2]! - volts[part.type === 'pmos' ? 0 : 1]!))} ${part.type === 'pmos' ? 'below its source' : 'above its source'}`
        : `${ampsText(amps[2]!)} at its base ${Math.abs(amps[2]!) > NO_AMPS ? 'hold it open' : 'leave it shut'}`;
      if (!o) return `The sluice is shut: ${by}.`;
      return `The sluice is ${o >= 1 ? 'wide open' : 'partly open'}: ${by}.`;
    }
    case 'bulb':
      return flows
        ? `${how} squeeze through a wire thinner than a hair and make it hot.`
        : 'Nothing flows, so it stays cold.';
    case 'motor':
      return flows ? `${how} push the paddle wheel round.` : 'Nothing pushes the wheel.';
    default:
      return always;
  }
}
