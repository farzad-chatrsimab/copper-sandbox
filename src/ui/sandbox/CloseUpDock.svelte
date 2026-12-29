<script lang="ts">
  /** What goes on inside a part, shown big below the bench: a picture that moves, and the story. */
  import { onMount } from 'svelte';
  import { PART_DEFS, type PartInstance } from '../../engine';
  import { onPaletteChange } from '../../styles/tokens';
  import Icon from '../components/Icon.svelte';
  import {
    closeUpOf,
    drawInside,
    H,
    insideOf,
    Motion,
    NO_TALE,
    sameTale,
    tell,
    W,
    type Tale,
  } from '../inside';
  import Signs from '../inside/Signs.svelte';
  import { doc } from '../state/doc.svelte';
  import { settings } from '../state/settings.svelte';
  import { sim } from '../state/sim.svelte';

  interface Props {
    id: string;
    onclose: () => void;
  }
  let { id, onclose }: Props = $props();

  const part = $derived.by((): PartInstance | null => {
    void doc.version;
    return doc.circuit.parts.find((p) => p.id === id) ?? null;
  });
  const closeUp = $derived(part ? closeUpOf(part.type) : null);
  const label = $derived(doc.scene.labels.get(id) ?? '');

  /** What is said about it right now. */
  let tale = $state.raw<Tale>(NO_TALE);

  // ------------------------------------------------------------------ the picture

  let dock = $state<HTMLElement>();
  let canvas = $state<HTMLCanvasElement>();
  let raf = 0;
  let last = 0;
  /** When the words were last renewed: numbers that change all the time can't be read. */
  let told = 0;
  const TELL_EVERY = 250;
  const motion = new Motion();
  let dpr = $state(1);
  /** Device pixels to an art pixel, always a whole number of them. */
  let scale = $state(3);

  function invalidate(): void {
    if (!raf && typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(frame);
  }

  function frame(now: number): void {
    raf = 0;
    const moving = !!sim.live && sim.running && !settings.reducedMotion;
    const dt = last && moving ? Math.min(0.1, (now - last) / 1000) : 0;
    last = moving ? now : 0;
    motion.tick(dt);
    if (moving) invalidate();
    const ctx = canvas?.getContext('2d', { alpha: false });
    if (!part || !closeUp || !ctx) return;
    const s = insideOf(part, sim.live, motion, settings.data.voltageColors, doc.netlist ?? undefined);
    drawInside(ctx, closeUp, s, motion, scale);
    if (sim.running && now - told < TELL_EVERY) return;
    told = now;
    const next = tell(closeUp, s);
    if (!sameTale(next, tale)) tale = next;
  }

  $effect(() => {
    void id;
    motion.clear();
    told = 0;
  });

  $effect(() => {
    void part;
    void doc.version;
    void sim.live;
    void sim.running;
    void scale;
    void dpr;
    void settings.data.voltageColors;
    void settings.reducedMotion;
    invalidate();
  });

  /** The words beside the picture, or below it where there is no room for that. */
  let beside = $state(true);
  /** What the words get at least, with the gap: beside the picture, or below it (CSS pixels). */
  const COLUMN = 214;
  const LINES = 124;
  /** How much of the height the dock may take when the words are below the picture. */
  const SHARE = 0.68;
  /** What the view above it keeps in any case (`.stage` in Sandbox.svelte, CSS pixels). */
  const VIEW = 180;

  /** As big as it goes in whole pixels. */
  function fit(): void {
    if (!dock) return;
    const { paddingLeft, paddingTop, position } = getComputedStyle(dock);
    const w = dock.clientWidth - 2 * parseFloat(paddingLeft);
    const all = dock.parentElement!.clientHeight;
    const room = position === 'absolute' ? all : Math.min(SHARE * all, all - VIEW);
    const below = Math.min(w / W, (room - 2 * parseFloat(paddingTop) - LINES) / H);
    beside = w > 520 || (w - COLUMN) / W >= below;
    dpr = Math.max(1, Math.min(4, window.devicePixelRatio || 1));
    const h = dock.clientHeight - 2 * parseFloat(paddingTop);
    const most = beside ? Math.min((w - COLUMN) / W, h / H) : below;
    scale = Math.max(1, Math.floor(most * dpr + 0.01));
  }

  onMount(() => {
    fit();
    const ro = new ResizeObserver(fit);
    if (dock) for (const el of [dock, dock.parentElement!]) ro.observe(el);
    const off = onPaletteChange(invalidate);
    return () => {
      ro.disconnect();
      off();
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
  });
</script>

{#if part && closeUp}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="dock"
    class:below={!beside}
    style:--share="{SHARE * 100}%"
    role="region"
    aria-label="Inside {label}"
    bind:this={dock}
    onkeydown={(e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onclose();
    }}
  >
    <div class="pic" role="img" aria-label="{tale.title}. {tale.now}">
      <canvas
        bind:this={canvas}
        width={W * scale}
        height={H * scale}
        style:width="{(W * scale) / dpr}px"
        style:height="{(H * scale) / dpr}px"
        aria-hidden="true"
      ></canvas>
    </div>
    <div class="tale">
      <header>
        <div>
          <h2>{tale.title}</h2>
          <p class="who">{label} · {PART_DEFS[part.type]?.name}</p>
        </div>
        <button
          class="btn btn-sm btn-icon"
          aria-label="Close the close-up"
          title="Close (I)"
          onclick={onclose}
        >
          <Icon name="close" size={16} />
        </button>
      </header>
      <div class="scroll" role="group" aria-label="What goes on in it">
        <p class="now">{tale.now}</p>
        {#if tale.sum}<p class="sum">{tale.sum}</p>{/if}
        <p>{tale.about}</p>
        <Signs signs={closeUp.signs} />
      </div>
    </div>
  </div>
{/if}

<style>
  .dock {
    flex: 0 1 auto;
    display: flex;
    gap: 14px;
    height: min(max(52%, 220px), 420px);
    min-height: 0;
    padding: 8px;
    background: var(--ui-panel);
    border-top: 2px solid var(--c0);
    overflow: hidden;
  }
  .pic {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--c0);
    overflow: hidden;
  }
  .tale {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
  }
  h2 {
    margin: 0;
    font-family: var(--font-body);
    font-size: 19px;
    line-height: 1.15;
    color: var(--ui-text);
  }
  .who {
    margin: 2px 0 0;
    font-size: 15px;
    color: var(--ui-text-dim);
  }
  .scroll {
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-right: 4px;
  }
  .scroll p {
    margin: 0;
    font-size: 16px;
    line-height: 1.35;
    color: var(--ui-text-dim);
  }
  .scroll .now {
    font-size: 17px;
    color: var(--ui-text);
  }
  .scroll .sum {
    padding: 5px 8px;
    background: var(--c0);
    border-left: 4px solid var(--c9);
    color: var(--ui-text);
  }
  .dock.below {
    flex-direction: column;
    gap: 8px;
    height: auto;
    max-height: var(--share);
  }
  /* A phone on its side has no room for more than this, and neither has a very small one. */
  @media (max-height: 499.98px), (max-width: 640px) and (max-height: 659.98px) {
    .dock,
    .dock.below {
      position: absolute;
      inset: 0;
      z-index: 6;
      height: auto;
      max-height: none;
      border-top: 0;
    }
  }
</style>
