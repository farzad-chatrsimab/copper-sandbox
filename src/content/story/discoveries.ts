/**
 * Discoveries: things worth seeing once. Nobody has to look for them, and nothing depends on
 * them. They are noticed while the bench runs, whatever somebody builds and tries there.
 */
import type { CompiledPart } from '../../engine';
import { SOURCES, type Observer } from './observer';
import { LIGHTS, obvious } from './phrases';

export interface Discovery {
  id: string;
  title: string;
  /** A nudge for those who haven't made it yet. (These texts use the markup of rich.ts.) */
  hint: string;
  /** What is behind it, for those who have. */
  text: string;
  /** Pages of the Field Guide that say more. */
  guide: string[];
  /**
   * Begins to watch the bench, and says at every look whether this is it. (Without it, the page
   * itself notices: it's about how somebody looks, not about what the circuit does.)
   */
  watch?: () => Test;
}

export interface DiscoveryGroup {
  id: string;
  title: string;
  discoveries: Discovery[];
}

/** Whether this is it. It may have something to add, about this very circuit. */
type Test = (o: Observer) => boolean | string;
type Fact = (o: Observer) => boolean;

/** It is enough to be so for a moment. */
const once = (so: Fact) => (): Test => so;

/** It has to stay so for a while (the circuit's time, s). */
const lasting = (seconds: number, so: Fact) => (): Test => {
  let since: number | null = null;
  return (o) => {
    const { t } = o.moment!;
    if (!so(o)) since = null;
    else if (since === null || t < since) since = t;
    return since !== null && t - since >= seconds;
  };
};

/** A part broke in such a way. */
const broken = (how: RegExp) => once((o) => o.losses.some((l) => how.test(l.why.code)));

const parts = (o: Observer, ...types: string[]): CompiledPart[] =>
  o.moment!.parts.filter((p) => types.includes(p.type));
const has = (o: Observer, ...types: string[]): boolean => parts(o, ...types).length > 0;
const bright = (o: Observer, p: CompiledPart): boolean =>
  LIGHTS.has(p.type) && o.on(p) && o.is(p) !== 'glimmers';

/** The power that a part gives to the others (W). */
const gives = (o: Observer, p: CompiledPart): number => -o.moment!.across(p) * o.moment!.amps(p);
/** The most volts that all sources together could make. */
const given = (o: Observer): number =>
  o
    .moment!.parts.filter((p) => SOURCES.has(p.type))
    .reduce((sum, p) => sum + Math.abs(o.moment!.across(p)) + o.moment!.swing(p, 0), 0);

// ------------------------------------------------------------------ the ones that take some thought

/** The same motor turned one way, and then the other. */
function bothWays(): Test {
  const turned = new Map<string, number>();
  return (o) => {
    for (const p of parts(o, 'motor')) {
      const rpm = o.moment!.read(p, 'rpm');
      if (Math.abs(rpm) < 500) continue;
      const way = Math.sign(rpm);
      if ((turned.get(p.id) ?? way) !== way) return true;
      turned.set(p.id, way);
    }
    return false;
  };
}

/** Which of the parts that can be seen or heard are on. (A motor that only coasts isn't.) */
const running = (o: Observer): string =>
  o
    .moment!.parts.filter((p) => {
      if (LIGHTS.has(p.type)) return bright(o, p);
      return obvious(p) && o.on(p) && (p.type !== 'motor' || gives(o, p) < -1e-3);
    })
    .map((p) => p.id)
    .join();

/** Something around the circuit changed, and something went on or off. */
function senses(): Test {
  let before = '';
  let until = -1;
  return (o) => {
    const { t } = o.moment!;
    const now = running(o);
    const felt = o.deeds.some(
      (d) => ['lux', 'celsius', 'magnet', 'tilted'].includes(d.what) && d.part.type !== 'solar',
    );
    // (Another hand at the same time, and nobody could say what it was.)
    if (o.fresh || o.rewound || o.rewired || o.deeds.some((d) => d.what === 'pressed' || d.what === 'on'))
      until = -1;
    else if (felt) until = t + 1.5;
    const seen = t < until && now !== before && !o.moment!.parts.some((p) => o.beat(p.id));
    before = now;
    return seen;
  };
}

/** A button was pressed and let go, and what it did lasts. */
function memory(): Test {
  let before = '';
  let calm = '';
  let pressed = false;
  return (o) => {
    const { t, parts: all } = o.moment!;
    const push = o.deeds.find((d) => d.what === 'pressed');
    if (o.fresh || o.rewound || o.rewired) pressed = false;
    if (push?.to) before = calm;
    if (push) pressed = !push.to;
    else if (o.deeds.length) pressed = false;
    const now = running(o);
    if (!all.some((p) => o.is(p) === 'down')) calm = now;
    // (A capacitor that is still emptying remembers, too, but not for long.)
    const still = !all.some((p) => o.beat(p.id) || ['fills', 'empties', 'slows'].includes(o.is(p)));
    return pressed && still && t - o.touched > 4 && now !== before;
  };
}

const GATES: Record<string, string> = {
  '0001': 'AND',
  '0111': 'OR',
  '1110': 'NAND',
  '1000': 'NOR',
  '0110': 'XOR',
  '1001': 'XNOR',
};

/** What two switches make of one light, once all four ways have been tried: 'AND', 'XOR'… or ''. */
export class GateWatch {
  private circuit = '';
  /** For each of the four ways: whether the light is on, and which of the two gets a voltage. */
  private readonly seen = new Map<string, { on: boolean; high: [boolean, boolean] }>();

  look(o: Observer): string {
    const m = o.moment!;
    const inputs = parts(o, 'switch', 'slide', 'button');
    const lights = m.parts.filter((p) => LIGHTS.has(p.type));
    const [a, b] = inputs;
    const [light] = lights;
    const circuit = m.parts.map((p) => p.id).join();
    if (o.rewired || circuit !== this.circuit) this.seen.clear();
    this.circuit = circuit;
    if (!a || !b || !light || inputs.length > 2 || lights.length > 1) return '';
    if (o.beat(light.id) || m.t - o.touched < 0.4) return '';
    const set = (p: CompiledPart) => ['closed', 'right', 'down'].includes(o.is(p));
    const middle = (p: CompiledPart) => m.volts(p, 1) > given(o) / 2;
    const key = `${+set(a)}${+set(b)}`;
    this.seen.set(key, { on: bright(o, light), high: [middle(a), middle(b)] });
    if (this.seen.size < 4) return '';
    const flip = [this.flipped(a, 0), this.flipped(b, 1)] as const;
    let table = '';
    for (const x of [0, 1])
      for (const y of [0, 1])
        table += this.seen.get(`${flip[0] ? 1 - x : x}${flip[1] ? 1 - y : y}`)!.on ? 1 : 0;
    return GATES[table] ?? '';
  }

  /** A changeover switch means "yes" when it passes on a voltage, whichever side that is. */
  private flipped(p: CompiledPart, n: 0 | 1): boolean {
    if (p.type !== 'slide') return false;
    const high = (pos: string) =>
      [...this.seen].filter(([key]) => key[n] === pos).every(([, s]) => s.high[n]);
    return high('0') && !high('1');
  }
}

function gate(): Test {
  const watch = new GateWatch();
  return (o) => {
    const name = watch.look(o);
    return name && `This one is called ${name}.`;
  };
}

/** A wave is somewhere much bigger than the generator made it, and no coil has a part in it. */
function louder(o: Observer): boolean {
  const m = o.moment!;
  const [source] = parts(o, 'generator');
  if (!source || has(o, 'inductor', 'relay', 'motor') || !has(o, 'opamp', 'npn', 'pnp', 'nmos', 'pmos'))
    return false;
  const wave = m.swing(source, 0);
  if (wave < 5e-3 || wave > 1 || Number(source.props.hz) < 60 * m.speed) return false;
  return m.netlist.nets.some((_, net) => m.frame.vHigh[net]! - m.frame.vLow[net]! > 5 * wave);
}

/** The scope has something to draw. */
function wave(): Test {
  let looks = 0;
  return (o) => {
    const moves = parts(o, 'scope').some((p) => o.moment!.swing(p, 0) > 0.1 || o.moment!.swing(p, 1) > 0.1);
    looks = o.fresh || o.rewired ? 0 : looks + (moves ? 1 : 0);
    return looks >= 10;
  };
}

/** So many looks in a row at a thousandth of the speed. */
function slow(): Test {
  let looks = 0;
  return (o) => {
    looks = o.moment!.speed <= 1.1e-3 ? looks + 1 : 0;
    return looks >= 45;
  };
}

// ------------------------------------------------------------------ the list

export const DISCOVERY_GROUPS: DiscoveryGroup[] = [
  {
    id: 'light',
    title: 'Light',
    discoveries: [
      {
        id: 'first-light',
        title: 'First light',
        hint: 'Make something shine.',
        text: 'Out of the battery, through the light and back again: a way round is all that a current needs.',
        guide: ['circuit'],
        watch: once((o) => o.moment!.parts.some((p) => bright(o, p))),
      },
      {
        id: 'one-way',
        title: 'One-way street',
        hint: 'Put an LED in the wrong way round.',
        text: 'A current gets through an LED from the long leg to the short one, but never back. A diode does nothing else.',
        guide: ['polarity', 'diode'],
        watch: lasting(
          1,
          (o) =>
            !has(o, 'generator') &&
            parts(o, 'led').some((p) => o.is(p) === 'dark' && !o.beat(p.id) && o.moment!.across(p) < -1),
        ),
      },
      {
        id: 'rainbow',
        title: 'All five colours',
        hint: 'LEDs come in five colours here. Let all of them shine at the same time.',
        text: 'Each colour asks for its own voltage: red for about 1.9 V, blue and white for more than 3 V. The bluer the light, the more energy each electron has to bring along.',
        guide: ['led', 'resistor'],
        watch: once(
          (o) =>
            new Set(
              parts(o, 'led')
                .filter((p) => o.is(p) === 'shines')
                .map((p) => p.props.color),
            ).size >= 5,
        ),
      },
      {
        id: 'white',
        title: 'White out of three',
        hint: 'An RGB LED has a red, a green and a blue light in it. What do all three make together?',
        text: 'Our eyes have three kinds of sensors for colours, so three lights are enough to make white. Every screen works like this.',
        guide: ['rgb'],
        watch: lasting(0.5, (o) => parts(o, 'rgb').some((p) => o.is(p) === 'white')),
      },
      {
        id: 'digit',
        title: 'It can write',
        hint: 'A display has seven bars. Make a digit out of them.',
        text: 'Seven bars are enough for all ten digits. Clocks and lifts have counted with them for decades.',
        guide: ['display'],
        watch: lasting(0.5, (o) => parts(o, 'display').some((p) => /^\d$/.test(o.is(p)))),
      },
      {
        id: 'too-fast',
        title: 'Faster than the eye',
        hint: 'Let an LED blink faster and faster. When does it stop?',
        text: "It still goes on and off, but your eyes can't follow any more. Many lamps are dimmed like this: they are off for part of the time.",
        guide: ['led', 'oscillator'],
        watch: lasting(1, (o) => parts(o, 'led').some((p) => o.blur(p.id))),
      },
      {
        id: 'sun',
        title: 'Powered by the sun',
        hint: 'Make something run without a battery.',
        text: 'Light falls on the panel and sets electrons free, and they go round through your circuit. No fuel, no noise, and nothing that moves.',
        guide: ['solar'],
        watch: lasting(0.5, (o) => {
          const sources = o.moment!.parts.filter((p) => SOURCES.has(p.type));
          return sources.length > 0 && sources.every((p) => p.type === 'solar') && running(o) !== '';
        }),
      },
    ],
  },
  {
    id: 'motion',
    title: 'Motion and sound',
    discoveries: [
      {
        id: 'round',
        title: 'Round and round',
        hint: 'Make something turn.',
        text: 'In a motor, a current pushes against a magnet, and the push turns the shaft. The faster it turns, the less current it takes.',
        guide: ['motor'],
        watch: once((o) => parts(o, 'motor').some((p) => Math.abs(o.moment!.read(p, 'rpm')) > 500)),
      },
      {
        id: 'both-ways',
        title: 'And back again',
        hint: 'Can the same motor turn the other way, too?',
        text: 'Swap + and −, and a motor turns the other way round. Two changeover switches can do that for you, or four transistors.',
        guide: ['motor', 'slide'],
        watch: bothWays,
      },
      {
        id: 'generator',
        title: 'It works backwards, too',
        hint: 'Let a motor run with an LED beside it. Then cut both off from the battery.',
        text: 'A motor that is turned makes a voltage of its own. Most power stations work like this, and electric cars fill their batteries with it when they brake.',
        guide: ['motor'],
        watch: once((o) => {
          const motors = Math.max(0, ...parts(o, 'motor').map((p) => gives(o, p)));
          const others = o.moment!.parts.filter((p) => SOURCES.has(p.type)).map((p) => gives(o, p));
          return (
            motors > 2e-3 && others.every((w) => w < motors / 2) && o.moment!.parts.some((p) => bright(o, p))
          );
        }),
      },
      {
        id: 'click',
        title: 'Click!',
        hint: 'Let one circuit switch another one, with a click.',
        text: 'The coil in a relay is a magnet that pulls a contact over. The two circuits never touch each other.',
        guide: ['relay'],
        watch: once((o) => parts(o, 'relay').some((p) => o.is(p) === 'in')),
      },
      {
        id: 'rattle',
        title: 'The doorbell',
        hint: 'What does a relay do when the current for its coil goes through its own contact?',
        text: 'It pulls in, and that cuts off its own current. So it lets go, and the current is back, again and again. Old doorbells ring like this.',
        guide: ['relay', 'oscillator'],
        watch: lasting(
          0.3,
          (o) =>
            !has(o, 'generator', 'timer', 'opamp', 'npn', 'pnp', 'nmos', 'pmos') &&
            parts(o, 'relay').some((p) => o.moment!.read(p, 'blinks') > 4),
        ),
      },
      {
        id: 'concert-pitch',
        title: 'In tune',
        hint: 'Orchestras tune to one note. Can your speaker play it?',
        text: '440 times a second to and fro: that is the A that orchestras tune to.',
        guide: ['speaker', 'oscillator'],
        watch: lasting(0.5, (o) =>
          parts(o, 'speaker').some((p) => o.is(p) === 'hums' && Math.abs(o.moment!.read(p, 'hz') - 440) <= 6),
        ),
      },
      {
        id: 'dogs',
        title: 'Only for dogs',
        hint: "Make a note higher and higher, until you can't hear it any more.",
        text: 'People hear notes up to about 20 kHz, and fewer of them as they get older. Dogs hear notes about twice as high.',
        guide: ['speaker', 'generator'],
        watch: lasting(0.2, (o) =>
          parts(o, 'speaker').some((p) => o.is(p) === 'hums' && o.moment!.read(p, 'hz') > 2e4),
        ),
      },
    ],
  },
  {
    id: 'smoke',
    title: 'Smoke and sparks',
    discoveries: [
      {
        id: 'smoke',
        title: 'The magic smoke',
        hint: 'Nothing here costs anything. Burn something!',
        text: "Engineers say that parts run on smoke: once it has come out, they don't work any more. Here you can put it back in with one click.",
        guide: ['power', 'heat'],
        watch: broken(/-burnt$/),
      },
      {
        id: 'pop',
        title: 'Pop!',
        hint: 'Some capacitors have a + and a −, and they mean it.',
        text: 'The wrong way round, or with too many volts, gas builds up in an electrolytic capacitor until it bursts. The cross on its lid is there to tear open first.',
        guide: ['electrolytic'],
        watch: broken(/-popped$/),
      },
      {
        id: 'short-cut',
        title: 'The shortest way',
        hint: 'What does a battery do when nothing but a wire joins its + to its −?',
        text: 'With nothing in its way, as much current goes round as the battery can push, and all of it only makes heat. Try that here, and never with a real one.',
        guide: ['short-circuit', 'battery'],
        watch: lasting(0.2, (o) =>
          parts(o, 'battery').some(
            (p) =>
              -o.moment!.amps(p) > 0.5 && Math.abs(o.moment!.across(p)) < 0.35 * o.moment!.read(p, 'emf'),
          ),
        ),
      },
      {
        id: 'hero',
        title: 'A small hero',
        hint: 'Cause a short circuit that breaks nothing but one thin wire.',
        text: 'The fuse has blown, and everything else is still in one piece. That is all it is there for.',
        guide: ['fuse'],
        watch: once((o) => {
          const last = o.losses.at(-1);
          return !!last && o.moment!.t - last.t > 0.5 && o.losses.every((l) => l.type === 'fuse');
        }),
      },
      {
        id: 'meter-fuse',
        title: 'Everybody does it once',
        hint: 'There is a mistake that everybody makes with a multimeter. Once.',
        text: 'Set to amps, a multimeter is hardly more than a wire. Hold it to the two ends of a battery, and its fuse has to go.',
        guide: ['meter'],
        watch: broken(/^meter-fuse$/),
      },
      {
        id: 'kick',
        title: 'The kick of a coil',
        hint: "A coil doesn't like it when its current stops all at once. Try it.",
        text: 'A coil keeps its current going, whatever it takes. With no way left, the voltage shoots up to many times that of the battery. A diode beside the coil gives the current a way out.',
        guide: ['inductor', 'diode'],
        watch: once((o) => o.kicks.length > 0),
      },
      {
        id: 'holding-back',
        title: 'Not one milliamp more',
        hint: 'The bench supply has a second knob. Find out what it is for.',
        text: 'The supply lowers its voltage as far as it has to, so that no more current flows than you allowed. With a low limit, a mistake rarely burns anything.',
        guide: ['supply'],
        watch: lasting(0.3, (o) => parts(o, 'supply').some((p) => o.is(p) === 'limits')),
      },
      {
        id: 'too-hot',
        title: 'It takes a break',
        hint: 'Let a voltage regulator work much too hard.',
        text: 'A voltage regulator feels how hot it is. When it gets too hot, it switches itself off, cools down and tries again.',
        guide: ['regulator', 'heat'],
        watch: once((o) => parts(o, 'regulator').some((p) => o.is(p) === 'tripped')),
      },
      {
        id: 'undone',
        title: 'As if nothing had happened',
        hint: 'Smoke can go back into a part, but only here. Break something, and then turn back the time.',
        text: "The part is whole again, because it hasn't broken yet. No workshop in the world can do that.",
        guide: [],
        watch: once((o) => o.mended),
      },
    ],
  },
  {
    id: 'clever',
    title: 'Clever circuits',
    discoveries: [
      {
        id: 'alive',
        title: "It's alive!",
        hint: 'Build something that blinks, beeps or clicks all by itself.',
        text: 'Nobody touches it, and still it goes on and off. All it takes is something that fills up, and something that empties it again.',
        guide: ['oscillator', 'rc'],
        watch: once(
          (o) =>
            !has(o, 'generator') &&
            o.moment!.t - o.touched > 1 &&
            o.moment!.parts.some((p) => obvious(p) && o.beat(p.id) > 0),
        ),
      },
      {
        id: 'senses',
        title: 'It can feel',
        hint: 'Let a circuit notice something: light, warmth, a magnet, or that it was tilted.',
        text: 'Something around it changed, and the circuit did something about it. Street lamps, fridges and alarms work like this.',
        guide: ['divider', 'switching'],
        watch: senses,
      },
      {
        id: 'memory',
        title: 'It remembers',
        hint: 'Press a button and let it go. Can a circuit remember that?',
        text: 'The button has long been let go, and the circuit still knows that it was pressed. The fastest memory of a computer is made of millions of pairs of switches that hold each other like this.',
        guide: ['memory'],
        watch: memory,
      },
      {
        id: 'gate',
        title: 'It can decide',
        hint: 'Let one light depend on two switches, and try all four ways.',
        text: 'Two answers go in, and one comes out: that is a logic gate. Put enough of them together, and you have a computer.',
        guide: ['logic'],
        watch: gate,
      },
      {
        id: 'louder',
        title: 'Small wave, big wave',
        hint: 'Take a small wave from the function generator, and make it more than five times as big.',
        text: 'The small wave steers, and the battery does the work. That is what every amplifier does.',
        guide: ['amplifying', 'opamp'],
        watch: lasting(0.5, louder),
      },
      {
        id: 'more-volts',
        title: 'More than it had',
        hint: 'Can you get more volts out of a battery than it has?',
        text: 'A coil or a capacitor takes energy from the battery and puts its own voltage on top. You get more volts, but fewer amps: nothing comes from nothing.',
        guide: ['inductor', 'capacitor'],
        watch: lasting(1, (o) => {
          const most = given(o);
          return (
            most > 0.5 &&
            parts(o, 'capacitor', 'electrolytic').some((p) => Math.abs(o.moment!.across(p)) > 1.3 * most)
          );
        }),
      },
      {
        id: 'swing',
        title: 'Like a swing',
        hint: 'Put a coil and a capacitor side by side, give them a push, and let go.',
        text: 'The energy goes to and fro between the coil and the capacitor, a little less of it each time. A radio finds its station with a pair like this.',
        guide: ['inductor', 'oscillator'],
        watch: once((o) => o.rings.length > 0),
      },
      {
        id: 'stacked',
        title: 'Twice the push',
        hint: "One battery isn't enough? Put two of them in a row.",
        text: 'In a row, the volts of batteries add up. Side by side, their volts stay the same, but they last longer.',
        guide: ['battery', 'series'],
        watch: lasting(0.3, (o) => {
          const giving = parts(o, 'battery').filter((p) => -o.moment!.amps(p) > 1e-4);
          return giving.some((a) => giving.some((b) => a !== b && a.legs[1]!.net === b.legs[0]!.net));
        }),
      },
    ],
  },
  {
    id: 'looking',
    title: 'Ways of looking',
    discoveries: [
      {
        id: 'measured',
        title: 'Now you know',
        hint: 'Ask the multimeter something about your circuit.',
        text: 'Guessing is good, but measuring is better. A multimeter knows about volts, amps, ohms and more, and the circuit hardly notices that it is there.',
        guide: ['meter'],
        watch: lasting(0.5, (o) =>
          parts(o, 'meter').some((p) => {
            const reading = Math.abs(o.moment!.read(p, 'reading'));
            return reading > 1e-3 && reading < 1e12;
          }),
        ),
      },
      {
        id: 'wave',
        title: 'A picture of time',
        hint: 'The oscilloscope draws what a voltage does. Show it one that moves.',
        text: 'From left to right goes the time, and up and down goes the voltage. What was too fast to see stands still, and you can look at it as long as you like.',
        guide: ['scope', 'waves'],
        watch: wave,
      },
      {
        id: 'slow-motion',
        title: 'Slower than a wink',
        hint: 'Electricity is quick. Slow down the time until you can follow it.',
        text: 'At this speed, a wink of your eye would take minutes.',
        guide: ['how-real'],
        watch: slow,
      },
      {
        id: 'charges',
        title: 'The wrong way round',
        hint: 'Look at the charges on their way through the circuit. Where do they go?',
        text: 'People agreed that a current goes from + to − long before anybody knew about electrons. The electrons go the other way, and they are slower than a snail.',
        guide: ['current'],
      },
      {
        id: 'inside',
        title: 'A look inside',
        hint: 'Find out what goes on in a part while it works.',
        text: 'Nobody can open a transistor and still watch it work. Here you can.',
        guide: ['how-real'],
      },
    ],
  },
];

export const DISCOVERIES: Discovery[] = DISCOVERY_GROUPS.flatMap((g) => g.discoveries);
export const findDiscovery = (id: string): Discovery | undefined => DISCOVERIES.find((d) => d.id === id);

/** Watches for all of them at once. */
export class Explorer {
  private readonly watches = DISCOVERIES.flatMap((d) => (d.watch ? [{ id: d.id, seen: d.watch() }] : []));

  /**
   * What there is to discover in this look at the bench, and what there is to add about this very
   * circuit. (Whether somebody has seen it before is up to others.)
   */
  look(o: Observer): { id: string; more: string }[] {
    if (!o.moment) return [];
    return this.watches.flatMap(({ id, seen }) => {
      const so = seen(o);
      return so ? [{ id, more: typeof so === 'string' ? so : '' }] : [];
    });
  }
}
