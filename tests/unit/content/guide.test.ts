import { describe, expect, it } from 'vitest';
import { ICONS } from '../../../src/assets/icons';
import {
  circuitsFor,
  entryOfPart,
  findEntry,
  GUIDE,
  GUIDE_GROUPS,
  searchGuide,
} from '../../../src/content/guide';
import type { Demo } from '../../../src/content/guide';
import { setUp, start, turn } from '../../../src/content/guide/figures';
import { pageAbout, PROBLEM_PAGES } from '../../../src/content/guide/problems';
import { linksOf, plain } from '../../../src/content/rich';
import { findScenario, SCENARIOS } from '../../../src/content/scenarios';
import { CATEGORIES, compileNetlist, holesOf, legsOf, PART_DEFS, PART_TYPES } from '../../../src/engine';
import type { Lab } from '../../../src/content/lab';

const demos = GUIDE.flatMap((e) =>
  e.figure && typeof e.figure !== 'string' ? [[e.id, e.figure] as [string, Demo]] : [],
);

describe('the Field Guide', () => {
  it('has a page for every part, in the order of the drawer', () => {
    expect(PART_TYPES.filter((t) => entryOfPart(t)?.id !== t)).toEqual([]);
    for (const c of CATEGORIES) {
      const pages = GUIDE_GROUPS.find((g) => g.id === c.id)!.entries.map((e) => e.part);
      expect(pages.sort()).toEqual(PART_TYPES.filter((t) => PART_DEFS[t]!.category === c.id).sort());
    }
  });

  it('gives every page a name of its own, a picture, and all it needs', () => {
    expect(new Set(GUIDE.map((e) => e.id)).size).toBe(GUIDE.length);
    expect(new Set(GUIDE.map((e) => e.title)).size).toBe(GUIDE.length);
    for (const e of GUIDE) {
      expect(e.id).toMatch(/^[a-z0-9]+(-[a-z]+)*$/);
      expect(e.part ?? ICONS[e.icon as keyof typeof ICONS], e.id).toBeTruthy();
      expect(e.summary.length, e.id).toBeLessThan(110);
      expect(e.summary, e.id).toMatch(/[.?!]$/);
      for (const text of [e.body, e.analogy, e.hood]) {
        expect(text.trim().length, e.id).toBeGreaterThan(40);
        expect(plain(text), e.id).not.toMatch(/\*|`|\]\(|undefined|NaN/);
        // A minus is a minus, and a quote is a quote.
        expect(plain(text), e.id).not.toMatch(/(^|[\s(])-\d|[’‘“”]/);
      }
    }
  });

  it('only leads to places that exist', () => {
    const lost: string[] = [];
    const page = (from: string, id: string): void => {
      if (!findEntry(id)) lost.push(`${from}: ${id}`);
    };
    for (const e of GUIDE) {
      for (const text of [e.body, e.analogy, e.hood])
        for (const to of linksOf(text)) {
          if (to.startsWith('https://')) continue;
          if (!to.startsWith('scenario:')) page(e.id, to);
          else if (!findScenario(to.slice(9))) lost.push(`${e.id}: ${to}`);
          if (to === e.id) lost.push(`${e.id}: leads to itself`);
        }
      for (const id of e.see ?? []) page(e.id, id);
      for (const id of e.scenarios ?? []) if (!findScenario(id)) lost.push(`${e.id}: ${id}`);
    }
    for (const s of SCENARIOS) {
      for (const id of s.guide) page(s.id, id);
      for (const text of [...s.try, s.why])
        for (const to of linksOf(text)) if (!/^(scenario:|https:)/.test(to)) page(s.id, to);
    }
    expect(lost).toEqual([]);
  });

  it('is there when something goes wrong', () => {
    for (const [code, id] of Object.entries(PROBLEM_PAGES)) expect(findEntry(id), code).toBeDefined();
    expect(pageAbout('backwards', 'led')!.id).toBe('polarity');
    expect(pageAbout('battery-overloaded', 'battery')!.id).toBe('short-circuit');
    expect(pageAbout('led-overdriven', 'led')!.id).toBe('led');
    expect(pageAbout('something-new')).toBeUndefined();
  });

  it('shows circuits that go with a page, its own first', () => {
    const ids = circuitsFor(findEntry('led')!).map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('first-light');
    // Every ready-made circuit is found from somewhere.
    const found = new Set(GUIDE.flatMap((e) => circuitsFor(e).map((s) => s.id)));
    expect(SCENARIOS.filter((s) => !found.has(s.id)).map((s) => s.id)).toEqual([]);
  });
});

describe('looking something up', () => {
  const first = (query: string): string | undefined => searchGuide(query)[0]?.id;

  it('finds a part by its name, its number or what people call it', () => {
    for (const name of ['resistor', 'capacitor', 'switch', 'diode', 'motor', 'current', 'voltage'])
      expect(first(name)).toBe(name);
    expect(first('555')).toBe('timer');
    expect(first('7805')).toBe('regulator');
    expect(first('potentiometer')).toBe('pot');
    expect(first('LED')).toBe('led');
    expect(first('2N3904')).toBe('npn');
    expect(first('thermistor')).toBe('ntc');
  });

  it('wants all the words, and none of them in a hurry', () => {
    const both = searchGuide('base current');
    expect(both.length).toBeGreaterThan(0);
    expect(both.length).toBeLessThan(searchGuide('current').length);
    expect(searchGuide('xyzzy')).toEqual([]);
    expect(searchGuide('current xyzzy')).toEqual([]);
    expect(searchGuide('   ')).toEqual([]);
    // Nothing somebody types can upset it.
    for (const odd of ['(', '[a', 'a+b', '\\', '*', '.']) expect(() => searchGuide(odd)).not.toThrow();
    expect(searchGuide('.').length).toBeGreaterThan(0);
  });
});

describe('the moving pictures', () => {
  /** What a picture is there to show, and what it says while it does. */
  const MEANT: Record<string, string[]> = {
    supply: ['supply-limiting', 'burnt'],
    speaker: ['generator-loaded'],
    fuse: ['burnt'],
    bulb: ['burnt'],
    heat: ['overheating'],
    resistor: ['overheating'],
    led: ['led-overdriven'],
    battery: ['battery-overloaded'],
    'short-circuit': ['battery-overloaded'],
  };

  const trouble = (id: string, lab: Lab): string[] =>
    [...lab.broken.map((b) => b.damage), ...lab.warnings.map((w) => w.code)].filter(
      (t) => !MEANT[id]?.includes(t),
    );

  it('are wired up from leg to leg', () => {
    for (const [id, demo] of demos) {
      const c = demo.circuit();
      const nl = compileNetlist(c);
      expect(
        nl.diagnostics.filter((d) => d.severity === 'error').map((d) => d.code),
        id,
      ).toEqual([]);
      const ends = new Map<string, number>();
      for (const w of c.wires)
        for (const end of [w.a, w.b]) ends.set(end.join(), (ends.get(end.join()) ?? 0) + 1);
      const points = new Set(
        c.parts.flatMap((p) => [...legsOf(p), ...holesOf(p)].map((q) => `${q.x},${q.y}`)),
      );
      for (const [at, n] of ends) expect(points.has(at) || n > 1, `${id}: a loose end at ${at}`).toBe(true);
      if (demo.inside)
        expect(
          c.parts.map((p) => p.id),
          id,
        ).toContain(demo.inside);
    }
  });

  it('have knobs with names of their own that start where they can stand', () => {
    for (const [id, demo] of demos) {
      expect(new Set(demo.knobs.map((k) => k.label)).size, id).toBe(demo.knobs.length);
      for (const k of demo.knobs) {
        if (k.kind === 'dial') {
          expect(k.at, `${id}: ${k.label}`).toBeGreaterThanOrEqual(k.from);
          expect(k.at, `${id}: ${k.label}`).toBeLessThanOrEqual(k.to);
          if (k.log) expect(k.from).toBeGreaterThan(0);
        } else if (k.kind === 'choice') {
          expect(
            k.choices.map((c) => c[0]),
            `${id}: ${k.label}`,
          ).toContain(k.at);
        }
      }
    }
  });

  it.each(demos)('%s: runs however its knobs are turned', (id, demo) => {
    const speed = demo.speed ?? 1;
    const look = (lab: Lab, where: string): string => {
      lab.run(1.5 * speed).run(speed / 60);
      expect(trouble(id, lab), `${id}, ${where}`).toEqual([]);
      const said = demo.say?.(lab) ?? '';
      expect(said, `${id}, ${where}`).not.toMatch(/undefined|NaN|Infinity|null/);
      return said;
    };
    if (!demo.inside) expect(look(setUp(demo), 'to begin with')).not.toBe('');
    else look(setUp(demo), 'to begin with');
    for (const k of demo.knobs) {
      const ends =
        k.kind === 'dial' ? [k.from, k.to] : k.kind === 'choice' ? k.choices.map((c) => c[0]) : [!start(k)];
      for (const to of ends) {
        const lab = setUp(demo).run(0.2 * speed);
        turn(lab, k, to);
        look(lab, `${k.label} at ${to}`);
      }
    }
  });
});
