/**
 * What a part becomes in a schematic: one symbol for most, several for parts that are really
 * a few things in one package (a relay's coil and its contacts, the two amplifiers in an
 * LM358, the three lights in an RGB LED).
 *
 * A symbol stands upright: at most one pin up and one down, both on its middle line, and any
 * number at its sides. All measures are in cells (8 art pixels), from the top of its body.
 */
import type { CompiledPart, Netlist } from '../../engine';

export type Shape =
  | 'resistor'
  | 'pot'
  | 'ldr'
  | 'ntc'
  | 'capacitor'
  | 'electrolytic'
  | 'inductor'
  | 'battery'
  | 'supply'
  | 'solar'
  | 'generator'
  | 'switch'
  | 'button'
  | 'tilt'
  | 'reed'
  | 'changeover'
  | 'coil'
  | 'fuse'
  | 'diode'
  | 'schottky'
  | 'zener'
  | 'led'
  | 'bridge'
  | 'npn'
  | 'pnp'
  | 'nmos'
  | 'pmos'
  | 'phototransistor'
  | 'amp'
  | 'bulb'
  | 'motor'
  | 'buzzer'
  | 'speaker'
  | 'meter'
  | 'box'
  | 'ground'
  | 'flag';

export type Side = 'up' | 'down' | 'left' | 'right';

export interface UnitPin {
  /** Short name, written next to the pin of a box. */
  name: string;
  /** The part's legs behind it (a push button has two for each). */
  legs: number[];
  /** Where it sticks out (left and right swap when the symbol is mirrored). */
  side: Side;
  /** How far down a side pin is; on a box only the order counts. */
  y: number;
}

export interface Unit {
  /** Index of the part in the netlist. */
  part: number;
  id: string;
  /** Which one of its symbols this is ('' when there is only one). */
  sub: string;
  shape: Shape;
  /** Half the width of the body, and its height. */
  hw: number;
  h: number;
  pins: UnitPin[];
  /** A box: its side pins go wherever they suit the wiring, and it grows to fit. */
  box: boolean;
  /** Can be drawn upside down. */
  flips: boolean;
  /** Pushes current round instead of letting it through. */
  source: boolean;
  /**
   * The ways through it, between pins: how easily current gets along there, on a scale that only
   * serves to put its nets in order from high to low.
   */
  paths: { a: number; b: number; g: number }[];
}

type Draft = Omit<Unit, 'part' | 'id' | 'sub' | 'box' | 'flips' | 'source' | 'paths'> & Partial<Unit>;

/** A plain symbol with a pin up and a pin down. */
const two = (shape: Shape, up: number[], down: number[], more: Partial<Unit> = {}): Draft => ({
  shape,
  hw: 1,
  h: 3,
  pins: [
    { name: 'a', legs: up, side: 'up', y: 0 },
    { name: 'b', legs: down, side: 'down', y: 0 },
  ],
  flips: true,
  paths: [{ a: 0, b: 1, g: 1 }],
  ...more,
});

const ROUND: Partial<Unit> = { hw: 1.5 };
const SOURCE: Partial<Unit> = { source: true };

/** A symbol with one more pin at its side (a base, a gate, a wiper, a moving contact). */
const three = (
  shape: Shape,
  up: [string, number],
  side: [string, number],
  down: [string, number],
  y: number,
  paths: Unit['paths'],
  hw = 1.5,
): Draft => ({
  shape,
  hw,
  h: 3,
  pins: [
    { name: up[0], legs: [up[1]], side: 'up', y: 0 },
    { name: down[0], legs: [down[1]], side: 'down', y: 0 },
    { name: side[0], legs: [side[1]], side: 'left', y },
  ],
  flips: true,
  paths,
});

type BoxPin = [name: string, leg: number | number[], side: Side];

const box = (hw: number, pins: BoxPin[], paths: Unit['paths']): Draft => {
  const at = { left: 0, right: 0, up: 0, down: 0 };
  return {
    shape: 'box',
    hw,
    h: 3,
    box: true,
    pins: pins.map(([name, leg, side]) => ({
      name,
      legs: Array.isArray(leg) ? leg : [leg],
      side,
      y: at[side]++,
    })),
    paths,
  };
};

/** The symbols of a part. `used(leg)` tells whether something else is connected to a leg. */
function draftsOf(p: CompiledPart, used: (leg: number) => boolean): (Draft & { sub?: string })[] {
  switch (p.type) {
    case 'battery':
    case 'solar':
      return [two(p.type, [0], [1], SOURCE)];
    case 'supply':
    case 'generator':
      return [two(p.type, [0], [1], { ...SOURCE, ...ROUND })];
    case 'ground':
      return [
        {
          shape: 'ground',
          hw: 1,
          h: 1,
          pins: [{ name: 'g', legs: [0], side: 'up', y: 0 }],
          paths: [],
        },
      ];
    case 'flag':
      return [
        {
          shape: 'flag',
          hw: 2.5,
          h: 2,
          pins: [{ name: 'p', legs: [0], side: 'down', y: 0 }],
          paths: [],
        },
      ];
    case 'clamp':
      return [];
    case 'meter': {
      // Volts, ohms and milliamps at the red lead, big currents at the 10 A jack.
      const jack = used(2) && !used(0);
      const main = two('meter', [jack ? 2 : 0], [1], { ...ROUND, paths: [{ a: 0, b: 1, g: 0.01 }] });
      if (used(2) && used(0)) main.pins.push({ name: '10A', legs: [2], side: 'left', y: 1.5 });
      return [main];
    }
    case 'scope':
      return [
        box(
          3,
          [
            ['CH1', 0, 'left'],
            ['CH2', 1, 'left'],
            ['GND', 2, 'down'],
          ],
          [
            { a: 0, b: 2, g: 0.01 },
            { a: 1, b: 2, g: 0.01 },
          ],
        ),
      ];
    case 'resistor':
    case 'ldr':
    case 'ntc':
    case 'capacitor':
    case 'inductor':
    case 'fuse':
    case 'switch':
    case 'tilt':
    case 'reed':
    case 'electrolytic':
    case 'zener':
    case 'led':
    case 'phototransistor':
      return [two(p.type, [0], [1])];
    case 'diode':
      return [two(p.props.model === '1N5819' ? 'schottky' : 'diode', [0], [1])];
    case 'bulb':
    case 'motor':
    case 'buzzer':
    case 'speaker':
      return [two(p.type, [0], [1], ROUND)];
    case 'button':
      return [two('button', [0, 2], [1, 3])];
    case 'pot':
      return [
        three('pot', ['a', 0], ['w', 1], ['b', 2], 1.5, [
          { a: 0, b: 2, g: 2 },
          { a: 2, b: 1, g: 2 },
        ]),
      ];
    case 'slide':
      return [
        three('changeover', ['a', 0], ['c', 1], ['b', 2], 1.5, [
          { a: 0, b: 2, g: 1 },
          { a: 2, b: 1, g: 1 },
        ]),
      ];
    case 'relay':
      return [
        { ...two('coil', [0], [3], ROUND), sub: 'coil' },
        {
          ...three('changeover', ['NC', 2], ['COM', 1], ['NO', 4], 1.5, [
            { a: 0, b: 2, g: 1 },
            { a: 2, b: 1, g: 1 },
          ]),
          sub: 'contacts',
        },
      ];
    case 'npn':
      return [
        three('npn', ['C', 2], ['B', 1], ['E', 0], 1.5, [
          { a: 0, b: 1, g: 1 },
          { a: 2, b: 1, g: 0.5 },
        ]),
      ];
    case 'pnp':
      return [
        three('pnp', ['E', 0], ['B', 1], ['C', 2], 1.5, [
          { a: 0, b: 1, g: 1 },
          { a: 0, b: 2, g: 0.5 },
        ]),
      ];
    case 'nmos':
      return [
        three('nmos', ['D', 2], ['G', 1], ['S', 0], 1.5, [
          { a: 0, b: 1, g: 1 },
          { a: 2, b: 1, g: 0.01 },
        ]),
      ];
    case 'pmos':
      return [
        three('pmos', ['S', 2], ['G', 1], ['D', 0], 1.5, [
          { a: 0, b: 1, g: 1 },
          { a: 0, b: 2, g: 0.01 },
        ]),
      ];
    case 'bridge':
      return [
        {
          shape: 'bridge',
          hw: 2,
          h: 4,
          pins: [
            { name: '+', legs: [0], side: 'up', y: 0 },
            { name: '-', legs: [1], side: 'down', y: 0 },
            { name: '~', legs: [2], side: 'left', y: 2 },
            { name: '~', legs: [3], side: 'right', y: 2 },
          ],
          paths: [
            { a: 0, b: 2, g: 1 },
            { a: 0, b: 3, g: 1 },
            { a: 2, b: 1, g: 1 },
            { a: 3, b: 1, g: 1 },
          ],
        },
      ];
    case 'rgb':
      // Three LEDs that share a leg.
      return (['r', 'g', 'b'] as const).map((sub) => {
        const leg = { r: 0, g: 2, b: 3 }[sub];
        return { ...two('led', [leg], [1]), sub };
      });
    case 'display':
      return [
        box(
          3,
          [
            ['A', 6, 'left'],
            ['B', 5, 'left'],
            ['C', 3, 'left'],
            ['D', 1, 'left'],
            ['E', 0, 'left'],
            ['F', 8, 'left'],
            ['G', 9, 'left'],
            ['DP', 4, 'left'],
            ['COM', [2, 7], 'down'],
          ],
          [0, 1, 2, 3, 4, 5, 6, 7].map((a) => ({ a, b: 8, g: 1 })),
        ),
      ];
    case 'regulator':
      return [
        box(
          2.5,
          [
            ['IN', 0, 'left'],
            ['OUT', 2, 'right'],
            ['GND', 1, 'down'],
          ],
          [
            { a: 0, b: 1, g: 2 },
            { a: 1, b: 2, g: 1 },
          ],
        ),
      ];
    case 'tmp36':
      return [
        box(
          2.5,
          [
            ['V+', 0, 'up'],
            ['OUT', 1, 'right'],
            ['GND', 2, 'down'],
          ],
          [
            { a: 0, b: 1, g: 1 },
            { a: 1, b: 2, g: 1 },
          ],
        ),
      ];
    case 'timer':
      return [
        box(
          3,
          [
            ['VCC', 7, 'up'],
            ['GND', 0, 'down'],
            ['RST', 3, 'left'],
            ['DIS', 6, 'left'],
            ['THR', 5, 'left'],
            ['TRG', 1, 'left'],
            ['OUT', 2, 'right'],
            ['CTL', 4, 'right'],
          ],
          [
            { a: 0, b: 6, g: 1 },
            { a: 6, b: 1, g: 1 },
            { a: 0, b: 7, g: 0.02 },
            { a: 7, b: 1, g: 0.01 },
            { a: 3, b: 1, g: 0.01 },
          ],
        ),
      ];
    case 'opamp': {
      // Two amplifiers that share their power pins: whichever is in use gets those.
      const amp = (sub: 'A' | 'B', legs: [plus: number, minus: number, out: number], power: boolean) => {
        const pins: UnitPin[] = [
          { name: '+', legs: [legs[0]], side: 'left', y: 1 },
          { name: '-', legs: [legs[1]], side: 'left', y: 3 },
          { name: 'out', legs: [legs[2]], side: 'right', y: 2 },
        ];
        const paths = [{ a: 0, b: 1, g: 0.01 }];
        if (power) {
          pins.push(
            { name: 'V+', legs: [7], side: 'up', y: 0 },
            { name: 'V-', legs: [3], side: 'down', y: 0 },
          );
          paths.push({ a: 3, b: 2, g: 1 }, { a: 2, b: 4, g: 1 });
        }
        return { shape: 'amp' as const, hw: 2, h: 4, pins, paths, sub };
      };
      const first = used(0) || used(1) || used(2);
      const second = used(4) || used(5) || used(6);
      return [
        ...(first || !second ? [amp('A', [2, 1, 0], true)] : []),
        ...(second ? [amp('B', [4, 5, 6], !first)] : []),
      ];
    }
    default: {
      // A part this drawing knows nothing about yet: a box with all of its legs.
      const pins = p.legs.map((l, i): BoxPin => [l.name.toUpperCase(), i, i % 2 ? 'right' : 'left']);
      return pins.length ? [box(3, pins, [])] : [];
    }
  }
}

/** Every symbol of a circuit, in the order of its parts. */
export function unitsOf(nl: Netlist): Unit[] {
  const count = nl.nets.map((net) => new Set(net.legs.map((l) => l.part)).size);
  return nl.parts.flatMap((p) => {
    const used = (leg: number): boolean => (count[p.legs[leg]?.net ?? -1] ?? 0) > 1;
    return draftsOf(p, used).map((d): Unit => ({
      part: p.index,
      id: p.id,
      sub: '',
      box: false,
      flips: false,
      source: false,
      paths: [],
      ...d,
    }));
  });
}
