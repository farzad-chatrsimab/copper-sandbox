<script lang="ts">
  /**
   * Multi-colour pixel art. Each row is a string of characters:
   * `.` or space = transparent, `0`–`9`/`a`–`f` = palette slot (hex digit).
   * Colours come from the active theme, so the art re-skins with the palette.
   */
  interface Props {
    rows: readonly string[];
    /** CSS pixels per art pixel. */
    scale?: number;
    label?: string;
    class?: string;
  }

  let { rows, scale = 4, label, class: className = '' }: Props = $props();

  const width = $derived(Math.max(...rows.map((r) => r.length)));
  const height = $derived(rows.length);

  /** One path per colour: horizontal runs of the same slot become one rect. */
  const layers = $derived.by(() => {
    const paths: Record<number, string> = {};
    rows.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        const ch = row[x]!;
        const slot = parseInt(ch, 16);
        if (Number.isNaN(slot)) {
          x++;
          continue;
        }
        let end = x;
        while (end < row.length && row[end] === ch) end++;
        paths[slot] = (paths[slot] ?? '') + `M${x} ${y}h${end - x}v1h${x - end}z`;
        x = end;
      }
    });
    return Object.entries(paths).map(([k, d]) => [Number(k), d] as const);
  });
</script>

<svg
  class={className}
  width={width * scale}
  height={height * scale}
  viewBox="0 0 {width} {height}"
  shape-rendering="crispEdges"
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
>
  {#each layers as [slot, d] (slot)}
    <path {d} fill="var(--c{slot})" />
  {/each}
</svg>
