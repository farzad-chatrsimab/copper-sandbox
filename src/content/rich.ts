/**
 * The markup that lessons are written in: a pinch of Markdown, turned into plain data that a
 * component draws. No HTML gets through, so a text can never do more than be read.
 *
 *   **bold**  *stress*  `value or key`  [words](led)
 *   - a list
 *   > a sum: I = U ÷ R
 *
 * A link goes to a page of the Field Guide ('led'), to a ready-made circuit ('scenario:blinks'),
 * to a challenge ('challenge:not') or out to the web ('https://…').
 */
export type Inline =
  { kind: 'text' | 'strong' | 'em' | 'code'; text: string } | { kind: 'link'; text: string; to: string };

export type Block =
  { kind: 'p'; line: Inline[] } | { kind: 'list'; items: Inline[][] } | { kind: 'sum'; lines: Inline[][] };

/** A number and its unit stay on one line. */
export const tidy = (text: string): string =>
  text.replace(/(\d) (?=(?:°C|%|[pnµmkM]?(?:V|A|W|F|H|s|Hz|Ω|lx))(?![A-Za-z]))/g, '$1\u00a0');

const MARKS = /\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`|\[(.+?)\]\((.+?)\)/g;

/** One line of text. */
export function parseLine(raw: string): Inline[] {
  const text = tidy(raw);
  const out: Inline[] = [];
  let from = 0;
  for (const m of text.matchAll(MARKS)) {
    if (m.index > from) out.push({ kind: 'text', text: text.slice(from, m.index) });
    const [all, strong, em, code, words, to] = m;
    if (strong !== undefined) out.push({ kind: 'strong', text: strong });
    else if (em !== undefined) out.push({ kind: 'em', text: em });
    else if (code !== undefined) out.push({ kind: 'code', text: code });
    else out.push({ kind: 'link', text: words!, to: to! });
    from = m.index + all.length;
  }
  if (from < text.length) out.push({ kind: 'text', text: text.slice(from) });
  return out;
}

/** Paragraphs, lists and sums. An empty line ends each of them; line breaks inside are only spaces. */
export function parseText(text: string): Block[] {
  return text
    .trim()
    .split(/\n\s*\n/)
    .filter((part) => part.trim())
    .map((part): Block => {
      const lines = part.trim().split(/\n\s*/);
      if (lines[0]!.startsWith('> '))
        return { kind: 'sum', lines: lines.map((l) => parseLine(l.replace(/^> ?/, ''))) };
      if (!lines[0]!.startsWith('- ')) return { kind: 'p', line: parseLine(lines.join(' ')) };
      const items: string[] = [];
      for (const l of lines) {
        if (l.startsWith('- ')) items.push(l.slice(2));
        else items[items.length - 1] += ' ' + l;
      }
      return { kind: 'list', items: items.map(parseLine) };
    });
}

/** The words alone, for searching and for reading out. */
export const plain = (text: string): string => text.replace(MARKS, (_, a, b, c, d) => a ?? b ?? c ?? d);

/** Where the links of a text go. */
export const linksOf = (text: string): string[] => [...text.matchAll(MARKS)].flatMap((m) => m[5] ?? []);
