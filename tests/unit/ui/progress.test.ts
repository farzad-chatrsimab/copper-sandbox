import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mergeProgress,
  noProgress,
  PROGRESS_KEY,
  sanitizeProgress,
} from '../../../src/ui/state/progress-data';

describe('saved progress', () => {
  it('survives whatever is in the browser', () => {
    for (const junk of [null, 3, 'no', [], { solved: 4, found: 'x' }, { solved: null, found: {} }])
      expect(sanitizeProgress(junk)).toEqual(noProgress());
    expect(
      sanitizeProgress({
        solved: { light: 2, 'ten-times': 0, half: -1, own: 1.5, '<b>': 3, five: '4' },
        found: ['smoke', 'smoke', 7, 'No Good', 'magic-smoke'],
      }),
    ).toEqual({ solved: { light: 2, 'ten-times': 0 }, found: ['smoke', 'magic-smoke'] });
  });

  it('keeps the best of two', () => {
    const a = { solved: { light: 3, own: 2 }, found: ['a', 'b'] };
    const b = { solved: { light: 1, half: 4 }, found: ['b', 'c'] };
    expect(mergeProgress(a, b)).toEqual({ solved: { light: 1, own: 2, half: 4 }, found: ['a', 'b', 'c'] });
  });
});

describe('the store', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.resetModules();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  const open = async () => (await import('../../../src/ui/state/progress.svelte')).progress;
  const saved = () => JSON.parse(store.get(PROGRESS_KEY)!) as unknown;

  it('remembers what was solved, and the fewest parts', async () => {
    const progress = await open();
    expect(progress.solve('light', 3)).toBe(true);
    expect(progress.solve('light', 5)).toBe(false);
    expect(progress.data.solved).toEqual({ light: 3 });
    progress.solve('light', 1);
    expect(saved()).toEqual({ solved: { light: 1 }, found: [] });
  });

  it("doesn't lose what another tab has saved", async () => {
    const progress = await open();
    store.set(PROGRESS_KEY, JSON.stringify({ solved: { own: 2 }, found: ['smoke'] }));
    expect(progress.find('glow')).toBe(true);
    expect(progress.find('glow')).toBe(false);
    expect(saved()).toEqual({ solved: { own: 2 }, found: ['smoke', 'glow'] });
  });

  it('can start over with one of the two', async () => {
    const progress = await open();
    progress.solve('light', 1);
    progress.find('smoke');
    progress.forget('solved');
    expect(progress.data).toEqual({ solved: {}, found: ['smoke'] });
    expect(saved()).toEqual({ solved: {}, found: ['smoke'] });
  });

  it('goes on without a place to save anything', async () => {
    vi.stubGlobal('localStorage', undefined);
    const progress = await open();
    expect(progress.solve('light', 1)).toBe(true);
    expect(progress.data.solved).toEqual({ light: 1 });
  });
});
