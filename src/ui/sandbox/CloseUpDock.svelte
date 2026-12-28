<script lang="ts">
  /** What goes on inside a part, shown big below the bench: a picture that moves, and the story. */
  import { onMount } from 'svelte';
  import { PART_DEFS, type PartInstance } from '../../engine';
  import { onPaletteChange } from '../../styles/tokens';
  import Icon from '../components/Icon.svelte';
  import {
    closeUpOf,
    drawInside,
    drawSign,
    H,
    insideOf,
    Motion,
    SIGN,
    SIGNS,
    W,
    type CloseUp,
    type Inside,
    type Sign,
  } from '../inside';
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
  interface Tale {
    title: string;
    about: string;
    now: string;
    sum: string;
  }
  let tale = $state<Tale>({ title: '', about: '', now: '', sum: '' });

  function tell(up: CloseUp, s: Inside): Tale {
    const say = (t: string | ((s: Inside) => string)): string => (typeof t === 'function' ? t(s) : t);
    return {
      title: say(up.title),
      about: say(up.about),
      now: up.now(s),
      sum: s.on ? (up.sum?.(s) ?? '') : '',
    };
  }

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
    if (JSON.stringify(next) !== JSON.stringify(tale)) tale = next;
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
  /** What the words get at least when they are beside it, with the gap (CSS pixels). */
  const WORDS = 214;

  /** As big as it goes in whole pixels. */
  function fit(): void {
    if (!dock) return;
    const { paddingLeft, paddingTop } = getComputedStyle(dock);
    const w = dock.clientWidth - 2 * parseFloat(paddingLeft);
    const h = dock.clientHeight - 2 * parseFloat(paddingTop);
    beside = w > 520;
    dpr = Math.max(1, Math.min(4, window.devicePixelRatio || 1));
    const most = beside ? Math.min((w - WORDS) / W, h / H) : w / W;
    scale = Math.max(1, Math.floor(most * dpr + 0.01));
  }

  onMount(() => {
    fit();
    const ro = new ResizeObserver(fit);
    if (dock) ro.observe(dock);
    const off = onPaletteChange(invalidate);
    return () => {
      ro.disconnect();
      off();
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
  });

  // ------------------------------------------------------------------ the signs

  const signs = $derived<readonly Sign[]>(
    closeUp ? [...closeUp.signs.filter((s) => s !== 'current'), 'current'] : [],
  );

  function sign(el: HTMLCanvasElement, which: Sign) {
    const paint = (): void => {
      const k = Math.round(2 * Math.max(1, window.devicePixelRatio || 1));
      el.width = SIGN.w * k;
      el.height = SIGN.h * k;
      const ctx = el.getContext('2d', { alpha: false });
      if (ctx) drawSign(ctx, which, k);
    };
    paint();
    return { destroy: onPaletteChange(paint) };
  }
</script>

{#if part && closeUp}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="dock"
    class:below={!beside}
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
        <ul aria-label="What is in the picture">
          {#each signs as s (s)}
            <li><canvas use:sign={s} aria-hidden="true"></canvas> {SIGNS[s]}</li>
          {/each}
        </ul>
      </div>
    </div>
  </div>
{/if}

<style>
  .dock {
    flex: none;
    display: flex;
    gap: 14px;
    height: min(max(46%, 220px), 64%, 420px);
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
  ul {
    list-style: none;
    margin: 0;
    padding: 6px 0 2px;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    font-size: 15px;
    color: var(--ui-text-dim);
  }
  li {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  li canvas {
    flex: none;
    width: 26px;
    height: 18px;
  }
  .dock.below {
    flex-direction: column;
    gap: 8px;
    height: auto;
    max-height: 58%;
  }
</style>
