import { applyTheme } from '../../styles/tokens';
import { DEFAULT_SETTINGS, SETTINGS_KEY, sanitizeSettings, type SettingsData } from './settings-data';

function load(): SettingsData {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return sanitizeSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * App-wide settings (Svelte 5 runes). Changes are saved to localStorage and applied
 * to the document (theme variables, CRT and reduced-motion classes) automatically.
 */
class Settings {
  data = $state<SettingsData>(typeof localStorage === 'undefined' ? { ...DEFAULT_SETTINGS } : load());
  /** Mirrors the OS `prefers-reduced-motion` media query. */
  systemReducedMotion = $state(false);

  constructor() {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.systemReducedMotion = mq.matches;
    mq.addEventListener('change', (e) => (this.systemReducedMotion = e.matches));

    $effect.root(() => {
      $effect(() => {
        const snapshot = $state.snapshot(this.data);
        try {
          localStorage.setItem(SETTINGS_KEY, JSON.stringify(snapshot));
        } catch {
          // Private mode or quota: settings simply won't persist.
        }
      });
      $effect(() => {
        const root = document.documentElement;
        applyTheme(this.data.theme, root);
        root.classList.toggle('crt', this.data.crt);
        root.classList.toggle('reduce-motion', this.reducedMotion);
      });
    });
  }

  get reducedMotion(): boolean {
    return this.data.motion === 'reduce' || (this.data.motion === 'system' && this.systemReducedMotion);
  }

  reset(): void {
    this.data = { ...DEFAULT_SETTINGS };
  }
}

export const settings = new Settings();
