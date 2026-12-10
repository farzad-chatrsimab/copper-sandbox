/**
 * Saving circuits in the browser with IndexedDB (idb-keyval): the autosave slot, plus a
 * list of named saves ("My circuits"). If IndexedDB isn't available (some private modes),
 * everything quietly falls back to memory for this visit.
 */
import { createStore, del, get, set, type UseStore } from 'idb-keyval';
import { normalizeCircuit, type Circuit } from '../../engine';

export interface SavedCircuit {
  id: string;
  name: string;
  /** Milliseconds since 1970. */
  updated: number;
  parts: number;
}

const AUTOSAVE = 'autosave';
const INDEX = 'index';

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

export async function saveAutosave(circuit: Circuit): Promise<void> {
  await write(AUTOSAVE, { circuit, updated: Date.now() });
}

export async function loadAutosave(): Promise<Circuit | null> {
  const saved = await read<{ circuit: unknown }>(AUTOSAVE);
  if (!saved?.circuit) return null;
  return normalizeCircuit(saved.circuit).circuit;
}

export async function listCircuits(): Promise<SavedCircuit[]> {
  const index = (await read<SavedCircuit[]>(INDEX)) ?? [];
  return [...index].sort((a, b) => b.updated - a.updated);
}

/** Save a copy under "My circuits". Pass an id to overwrite an earlier save. */
export async function saveCircuit(circuit: Circuit, id?: string): Promise<SavedCircuit> {
  const index = (await read<SavedCircuit[]>(INDEX)) ?? [];
  const entry: SavedCircuit = {
    id: id ?? `c${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
    name: circuit.name,
    updated: Date.now(),
    parts: circuit.parts.length,
  };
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
