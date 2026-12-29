/**
 * Hash-based routes. Everything lives after `#`, so GitHub Pages only ever serves
 * `index.html` and a refresh can never 404.
 *
 *   #/                       start menu
 *   #/sandbox                the workbench (keeps the current/autosaved circuit)
 *   #/sandbox?new=empty      an empty bench: a breadboard and a battery
 *   #/sandbox?new=first      the first circuit: battery, resistor and LED
 *   #/sandbox?scenario=id    load a starter scenario
 *   #/sandbox?challenge=id   load a challenge
 *   #/sandbox?build=…        a shared circuit (lz-string compressed JSON)
 *   #/guide, #/guide/led     the Field Guide (optionally at an entry)
 *   #/scenarios[/topic]      scenario gallery
 *   #/challenges[/topic]     challenges
 *   #/discoveries            what there is to discover, and what was discovered so far
 *   #/settings               settings
 */

export type RouteName =
  'menu' | 'sandbox' | 'guide' | 'scenarios' | 'challenges' | 'discoveries' | 'settings' | 'notfound';

export interface Route {
  name: RouteName;
  /** Path segments after the route name, URI-decoded. */
  params: string[];
  query: Record<string, string>;
}

const NAMES: Record<string, RouteName> = {
  '': 'menu',
  menu: 'menu',
  sandbox: 'sandbox',
  guide: 'guide',
  scenarios: 'scenarios',
  challenges: 'challenges',
  discoveries: 'discoveries',
  settings: 'settings',
};

/** Parse a `location.hash` value (with or without the leading `#`). */
export function parseHash(hash: string): Route {
  let h = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!h.startsWith('/')) h = '/' + h;
  const qIndex = h.indexOf('?');
  const path = qIndex >= 0 ? h.slice(0, qIndex) : h;
  const queryString = qIndex >= 0 ? h.slice(qIndex + 1) : '';

  const segments = path
    .split('/')
    .filter(Boolean)
    .map((s) => safeDecode(s));
  const head = segments[0] ?? '';
  const name = Object.hasOwn(NAMES, head) ? NAMES[head]! : 'notfound';

  const query: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(queryString)) query[k] = v;

  return { name, params: segments.slice(1), query };
}

/** Build a hash href such as `#/guide/led` or `#/sandbox?new=empty`. */
export function href(
  name: Exclude<RouteName, 'notfound'>,
  params: string[] = [],
  query: Record<string, string> = {},
): string {
  const base = name === 'menu' ? '#/' : `#/${name}`;
  const path = params.length ? base + '/' + params.map((p) => encodeURIComponent(p)).join('/') : base;
  const qs = new URLSearchParams(query).toString();
  return qs ? `${path}?${qs}` : path;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
