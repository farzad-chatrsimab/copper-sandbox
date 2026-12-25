<script lang="ts">
  /** The screen of an oscilloscope, as wide as there is room, with a cursor to read values off. */
  import { formatSI, type PartInstance } from '../../engine';
  import { SCOPE } from '../../engine/parts/models';
  import { channels, columnAt, paintScope } from '../bench/scope';
  import { voltsText } from '../bench/readings';
  import { onPaletteChange } from '../../styles/tokens';
  import { sim } from '../state/sim.svelte';

  interface Props {
    part: PartInstance;
    /** Fit into the height there is as well. */
    fit?: boolean;
  }
  let { part, fit = false }: Props = $props();

  let canvas: HTMLCanvasElement;
  let room = $state(0);
  let tall = $state(0);
  let theme = $state(0);
  /** Where the pointer is across the screen (0 to 1), or null. */
  let cursor = $state<number | null>(null);

  /** The line of text below the screen (px). */
  const LINE = 26;
  const width = $derived(
    fit ? Math.min(room, Math.floor(((tall - LINE) * SCOPE.across) / SCOPE.down)) : room,
  );
  const height = $derived(Math.round((width * SCOPE.down) / SCOPE.across));
  const trace = $derived(sim.live?.frame.traces[part.id]);
  const second = $derived(!!sim.live && sim.joined(part.id, 1));
  const time = $derived(Number(part.props.time ?? 0.1));

  $effect(() => onPaletteChange(() => theme++));

  $effect(() => {
    void theme;
    const ctx = canvas.getContext('2d');
    if (!ctx || !width) return;
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    paintScope(ctx, w, h, trace, part.props, { line: Math.round(2 * dpr), detail: true, second });
  });

  /** What the screen is waiting for or doing, in a word or two. */
  const doing = $derived.by(() => {
    if (!sim.powered) return 'Off';
    if (!trace) return part.props.mode === 'normal' ? 'Waiting for a trigger' : 'Starting';
    return trace.kind === 'roll' ? 'Rolling by' : trace.kind === 'trigger' ? 'Triggered' : 'No trigger yet';
  });

  /** The moment and the voltages under the pointer. */
  const readout = $derived.by(() => {
    if (cursor === null || !trace) return null;
    const from = trace.kind === 'roll' ? SCOPE.across : SCOPE.before;
    const t = (cursor * SCOPE.across - from) * time;
    const volts = channels(part.props)
      .slice(0, second ? 2 : 1)
      .flatMap((ch) => {
        const c = columnAt(trace, ch.n, time, cursor!, 1 / Math.max(1, width));
        return c ? [{ n: ch.n, text: voltsText((c[0] + c[1]) / 2) }] : [];
      });
    return { at: formatSI(Math.abs(t) < time / 1000 ? 0 : t, 's'), volts };
  });

  function move(e: PointerEvent): void {
    const r = canvas.getBoundingClientRect();
    cursor = Math.min(0.999, Math.max(0, (e.clientX - r.left) / r.width));
  }
</script>

<div class="screen" class:fit bind:clientWidth={room} bind:clientHeight={tall}>
  <div
    class="glass"
    role="img"
    aria-label="Screen of the oscilloscope: {doing.toLowerCase()}"
    style:width="{width}px"
    style:height="{height}px"
  >
    <canvas bind:this={canvas} onpointermove={move} onpointerleave={() => (cursor = null)}></canvas>
    {#if cursor !== null && trace}
      <span class="cursor" style:left="{cursor * 100}%"></span>
    {/if}
  </div>
  <p class="line mono">
    {#if readout}
      <span>{readout.at}</span>
      {#each readout.volts as v (v.n)}<span class="ch{v.n}">{v.text}</span>{/each}
    {:else}
      <span>{formatSI(time, 's')} a square</span>
      <span class="state">{doing}</span>
    {/if}
  </p>
</div>

<style>
  .screen {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .fit {
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  .fit .line {
    width: 100%;
  }
  .glass {
    position: relative;
    flex: none;
    box-shadow: 0 0 0 2px var(--ui-panel-hi);
    background: var(--c0);
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    image-rendering: pixelated;
    touch-action: none;
    cursor: crosshair;
  }
  .cursor {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--ui-text);
    opacity: 0.7;
    pointer-events: none;
  }
  .line {
    display: flex;
    gap: 14px;
    margin: 0;
    font-size: 17px;
    min-height: 22px;
  }
  .state {
    margin-left: auto;
    color: var(--ui-text-dim);
  }
  .ch1 {
    color: var(--sig-ch-1);
  }
  .ch2 {
    color: var(--sig-ch-2);
  }
</style>
