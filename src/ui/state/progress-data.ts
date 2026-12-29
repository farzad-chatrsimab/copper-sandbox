/** What somebody has done so far. It is only kept for their own pleasure: nothing depends on it. */
export interface Progress {
  /** Solved challenges, and the fewest parts that took. */
  solved: Record<string, number>;
  /** Discoveries, in the order they were made. */
  found: string[];
}

export const PROGRESS_KEY = 'copper-sandbox:progress:v1';

export const noProgress = (): Progress => ({ solved: {}, found: [] });

const NAME = /^[a-z][a-z0-9-]{0,40}$/;

/** What was saved in the browser, without whatever makes no sense. */
export function sanitizeProgress(raw: unknown): Progress {
  const out = noProgress();
  if (!raw || typeof raw !== 'object') return out;
  const { solved, found } = raw as Partial<Record<keyof Progress, unknown>>;
  if (solved && typeof solved === 'object')
    for (const [id, parts] of Object.entries(solved))
      if (NAME.test(id) && Number.isInteger(parts) && (parts as number) >= 0)
        out.solved[id] = parts as number;
  if (Array.isArray(found))
    out.found = [...new Set(found.filter((id): id is string => typeof id === 'string' && NAME.test(id)))];
  return out;
}

/** The best of both (another tab may have saved something in the meantime). */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const solved = { ...a.solved };
  for (const [id, parts] of Object.entries(b.solved)) solved[id] = Math.min(parts, solved[id] ?? parts);
  return { solved, found: [...new Set([...a.found, ...b.found])] };
}
