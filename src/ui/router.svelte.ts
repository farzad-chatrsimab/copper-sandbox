import { href, parseHash, type Route, type RouteName } from './route';

/** Reactive hash router (Svelte 5 runes). */
class Router {
  route = $state<Route>(parseHash(typeof location === 'undefined' ? '' : location.hash));

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('hashchange', () => {
        this.route = parseHash(location.hash);
      });
    }
  }

  /** Navigate to a hash such as `#/guide/led`. `replace` avoids a new history entry. */
  go(hash: string, replace = false): void {
    if (replace) {
      history.replaceState(null, '', hash);
      this.route = parseHash(hash);
    } else if (location.hash === hash) {
      this.route = parseHash(hash);
    } else {
      location.hash = hash;
    }
  }

  to(
    name: Exclude<RouteName, 'notfound'>,
    params: string[] = [],
    query: Record<string, string> = {},
    replace = false,
  ): void {
    this.go(href(name, params, query), replace);
  }
}

export const router = new Router();
