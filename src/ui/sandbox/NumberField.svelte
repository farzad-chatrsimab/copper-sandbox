<script lang="ts">
  import { E12, E24, eValues, formatSI, parseSI } from '../../engine';

  interface Props {
    value: number;
    label: string;
    unit?: string;
    min?: number;
    max?: number;
    /** Arrows step through this standard series (resistors, capacitors). */
    series?: 'E12' | 'E24';
    integer?: boolean;
    id?: string;
    onchange: (value: number) => void;
  }
  let {
    value,
    label,
    unit = '',
    min = -Infinity,
    max = Infinity,
    series,
    integer = false,
    id,
    onchange,
  }: Props = $props();

  const SI = new Set(['Ω', 'F', 'H', 'V', 'A', 'W', 's', 'Hz']);

  function show(v: number): string {
    if (SI.has(unit)) return formatSI(v, unit);
    const n = integer ? String(Math.round(v)) : String(Math.round(v * 1000) / 1000);
    return unit ? `${n} ${unit}` : n;
  }

  let text = $state('');
  let editing = $state(false);
  let bad = $state(false);

  $effect(() => {
    const v = value;
    if (!editing) text = show(v);
  });

  /** "4k7", "4.7 kΩ", "100n", "300 lx", "25" all work. */
  function parse(t: string): number | null {
    const s = t
      .trim()
      .replace(/\s*(lx|lux|°c|°|holes?|%)$/i, '')
      .replace(',', '.');
    if (!s) return null;
    const si = parseSI(s);
    if (si !== null) return si;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function clamp(v: number): number {
    const x = Math.min(max, Math.max(min, v));
    return integer ? Math.round(x) : x;
  }

  function commit(): void {
    editing = false;
    const v = parse(text);
    if (v === null) {
      bad = true;
      text = show(value);
      setTimeout(() => (bad = false), 1200);
      return;
    }
    bad = false;
    const x = clamp(v);
    text = show(x);
    if (x !== value) onchange(x);
  }

  /** 1, 2, 5, 10, 20, 50… within the range. */
  function ladder(): number[] {
    const out: number[] = min <= 0 ? [0] : [];
    for (let e = -12; e <= 9; e++) {
      for (const m of [1, 2, 5]) {
        const v = m * 10 ** e;
        if (v >= min && v <= max) out.push(Number(v.toPrecision(3)));
      }
    }
    return out;
  }

  function step(dir: 1 | -1): void {
    let next: number;
    if (integer || unit === '°C') {
      next = clamp(value + dir * (unit === '°C' ? 5 : 1));
    } else {
      const list = series ? eValues(min, max, series === 'E24' ? E24 : E12) : ladder();
      next =
        dir > 0
          ? (list.find((v) => v > value * (1 + 1e-9) + 1e-15) ?? value)
          : ([...list].reverse().find((v) => v < value * (1 - 1e-9) - 1e-15) ?? value);
    }
    if (next !== value) onchange(next);
  }

  function key(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      commit();
      (e.currentTarget as HTMLInputElement).select();
    } else if (e.key === 'Escape') {
      editing = false;
      text = show(value);
      (e.currentTarget as HTMLInputElement).blur();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      step(e.key === 'ArrowUp' ? 1 : -1);
    }
  }
</script>

<div class="num">
  <input
    type="text"
    {id}
    aria-label={label}
    class:bad
    inputmode="decimal"
    autocomplete="off"
    spellcheck="false"
    bind:value={text}
    onfocus={() => (editing = true)}
    onblur={commit}
    onkeydown={key}
  />
  <button class="btn btn-sm btn-icon" aria-label="Smaller {label.toLowerCase()}" onclick={() => step(-1)}>
    −
  </button>
  <button class="btn btn-sm btn-icon" aria-label="Bigger {label.toLowerCase()}" onclick={() => step(1)}>
    +
  </button>
</div>

<style>
  .num {
    display: flex;
    gap: 4px;
    align-items: stretch;
  }
  input {
    flex: 1;
    min-width: 0;
  }
  input.bad {
    border-color: var(--ui-danger);
  }
  .btn {
    font-family: var(--font-mono);
    font-size: 20px;
  }
</style>
