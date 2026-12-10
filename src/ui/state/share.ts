/**
 * Share links and file export/import. A shared circuit is the whole circuit as compressed
 * JSON in the URL hash (`#/sandbox?build=…`), so links work without any server. Anything
 * coming back in (links, files) is untrusted and goes through `normalizeCircuit`.
 */
import * as LZ from 'lz-string';
import { normalizeCircuit, type Circuit } from '../../engine';

// lz-string is CommonJS: depending on the bundler its functions sit on the namespace or on `default`.
const lz = ((LZ as unknown as { default?: typeof LZ }).default ?? LZ) as typeof LZ;

/** Links longer than this may be cut off by chat apps and e-mail clients. */
export const LONG_LINK = 8000;

export function encodeCircuit(circuit: Circuit): string {
  return lz.compressToEncodedURIComponent(JSON.stringify(circuit));
}

export function decodeCircuit(encoded: string): { circuit: Circuit; problems: string[] } | null {
  try {
    const json = lz.decompressFromEncodedURIComponent(encoded);
    if (!json) return null;
    return normalizeCircuit(JSON.parse(json));
  } catch {
    return null;
  }
}

/** A full link to the app with this circuit in it. */
export function shareLink(circuit: Circuit, base = `${location.origin}${location.pathname}`): string {
  return `${base}#/sandbox?build=${encodeCircuit(circuit)}`;
}

/** A file name for a circuit, e.g. `blinker.circuit.json`. */
export function circuitFileName(circuit: Circuit): string {
  const slug =
    circuit.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'circuit';
  return `${slug}.circuit.json`;
}

export function exportCircuit(circuit: Circuit): void {
  const blob = new Blob([JSON.stringify(circuit, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = circuitFileName(circuit);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Read a circuit file the user picked. */
export async function importCircuitFile(file: File): Promise<{ circuit: Circuit; problems: string[] }> {
  if (file.size > 5_000_000)
    return { circuit: normalizeCircuit(null).circuit, problems: ['That file is too big to be a circuit.'] };
  const text = await file.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { circuit: normalizeCircuit(null).circuit, problems: ['That file is not valid JSON.'] };
  }
  return normalizeCircuit(raw);
}
