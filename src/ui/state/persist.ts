/**
 * Saving circuits in the browser with IndexedDB (idb-keyval): the autosave slot, a list of
 * named saves ("My circuits"), and the last few benches that had to make room for another
 * circuit. If IndexedDB isn't available (some private modes), everything quietly falls back
 * to memory for this visit.
 */
import { createStore, del, get, set, type UseStore } from 'idb-keyval';
import { normalizeCircuit, type Circuit } from '../../engine';
import { asLesson, type LessonRef } from './lesson.svelte';

export interface SavedCircuit {
  id: string;
  name: string;
  /** Milliseconds since 1970. */
  updated: number;
  parts: number;
}

/** The bench as it was left. */
export interface Bench {
  circuit: Circuit;
  /** Its entry in My circuits, if it has one. */
  savedId: string | null;
  /** Worked on since it was opened or saved. */
  edited: boolean;
  lesson: LessonRef | null;
}

/** A bench that was put aside, in the list of them. */
export type PutAside = SavedCircuit & Omit<Bench, 'circuit'>;

const AUTOSAVE = 'autosave';
const INDEX = 'index';
const ASIDE = 'aside';
/** How many benches are kept when others take their place. */
const ASIDE_MAX = 5;

let store: UseStore | null = null;
const memory = new Map<string, unknown>();
let available = typeof indexedDB !== 'undefined';

function db(): UseStore | null {
  if (!available) return null;
  try {
    store ??= createStore('copper-sandbox', 'circuits');
    return store;
  } catch {
    available = false;
    return null;
  }
}

async function read<T>(key: string): Promise<T | undefined> {
  const s = db();
  if (s) {
    try {
      return await get<T>(key, s);
    } catch {
      available = false;
    }
  }
  return memory.get(key) as T | undefined;
}

async function write(key: string, value: unknown): Promise<void> {
  const s = db();
  if (s) {
    try {
      await set(key, value, s);
      return;
    } catch {
      available = false;
    }
  }
  memory.set(key, value);
}

async function remove(key: string): Promise<void> {
  const s = db();
  if (s) {
    try {
      await del(key, s);
      return;
    } catch {
      available = false;
    }
  }
  memory.delete(key);
}

/** False when saves only last until the tab is closed. */
export function persistent(): boolean {
  return available;
}

export async function saveAutosave(bench: Bench): Promise<void> {
  await write(AUTOSAVE, { ...bench, updated: Date.now() });
}

export async function loadAutosave(): Promise<Bench | null> {
  const saved = await read<Partial<Bench>>(AUTOSAVE);
  if (!saved?.circuit) return null;
  return {
    circuit: normalizeCircuit(saved.circuit).circuit,
    savedId: typeof saved.savedId === 'string' ? saved.savedId : null,
    // (An older version didn't write this down. Better keep one too many than lose one.)
    edited: saved.edited !== false,
    lesson: asLesson(saved.lesson),
  };
}

const entryFor = (circuit: Circuit): SavedCircuit => ({
  id: `c${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
  name: circuit.name,
  updated: Date.now(),
  parts: circuit.parts.length,
});

export async function listCircuits(): Promise<SavedCircuit[]> {
  const index = (await read<SavedCircuit[]>(INDEX)) ?? [];
  return [...index].sort((a, b) => b.updated - a.updated);
}

/** Save a copy under "My circuits". Pass an id to overwrite an earlier save. */
export async function saveCircuit(circuit: Circuit, id?: string): Promise<SavedCircuit> {
  const index = (await read<SavedCircuit[]>(INDEX)) ?? [];
  const entry: SavedCircuit = { ...entryFor(circuit), ...(id ? { id } : {}) };
  await write(`circuit:${entry.id}`, circuit);
  await write(INDEX, [...index.filter((e) => e.id !== entry.id), entry]);
  return entry;
}

export async function loadCircuit(id: string): Promise<{ circuit: Circuit; problems: string[] } | null> {
  const raw = await read<unknown>(`circuit:${id}`);
  return raw ? normalizeCircuit(raw) : null;
}

export async function deleteCircuit(id: string): Promise<void> {
  const index = (await read<SavedCircuit[]>(INDEX)) ?? [];
  await remove(`circuit:${id}`);
  await write(
    INDEX,
    index.filter((e) => e.id !== id),
  );
}

/** The benches that had to make room, the latest first. */
export async function listAside(): Promise<PutAside[]> {
  return (await read<PutAside[]>(ASIDE)) ?? [];
}

/** Keep a bench that has to make room for another one. Only the last few are kept. */
export async function putAside({ circuit, ...rest }: Bench): Promise<PutAside> {
  const entry: PutAside = { ...entryFor(circuit), ...rest };
  const all = [entry, ...(await listAside())];
  await write(`aside:${entry.id}`, circuit);
  await write(ASIDE, all.slice(0, ASIDE_MAX));
  for (const old of all.slice(ASIDE_MAX)) await remove(`aside:${old.id}`);
  return entry;
}

/** Take a bench back, which also takes it off the list. */
export async function takeBack(id: string): Promise<Bench | null> {
  const raw = await read<unknown>(`aside:${id}`);
  const list = await listAside();
  await remove(`aside:${id}`);
  await write(
    ASIDE,
    list.filter((e) => e.id !== id),
  );
  const entry = list.find((e) => e.id === id);
  if (!raw || !entry) return null;
  const { savedId, edited, lesson } = entry;
  return { circuit: normalizeCircuit(raw).circuit, savedId, edited, lesson: asLesson(lesson) };
}
