<script lang="ts">
  /**
   * A little circuit in a page of the Field Guide. It really runs, for as long as you can see it,
   * and its knobs can be turned: on the bench, or as a look inside one of its parts.
   */
  import { onMount, untrack } from 'svelte';
  import type { Demo } from '../../content/guide';
  import { setUp, start, turn } from '../../content/guide/figures';
  import { onPaletteChange } from '../../styles/tokens';
  import { liveFrame, type LiveFrame } from '../bench/live';
  import { Picture } from '../bench/picture';
  import Icon from '../components/Icon.svelte';
  import { keepUnits } from '../describe';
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
  import { settings } from '../state/settings.svelte';
  import KnobRow from './KnobRow.svelte';

  interface Props {
    demo: Demo;
    /** What the page is about. */
    title: string;
  }
  let { demo, title }: Props = $props();

  // (A page never changes its figure: the entry around it is made anew.)
  const { inside, knobs, say, speed = 1 } = untrack(() => demo);
  let lab = setUp(untrack(() => demo));
  const closeUp = inside ? closeUpOf(lab.part(inside).type) : null;
  const motion = new Motion();
  const drawn = (): Picture =>
    // (Of a breadboard with everything around it there is too much to show all of it.)
    new Picture(
      lab.circuit,
      lab.circuit.parts.some((p) => p.type === 'breadboard'),
    );
  let picture = closeUp ? null : drawn();

  let values = $state(knobs.map(start));
  let paused = $state(false);
  /** Something in it has broken. */
  let broken = $state(false);
  let words = $state.raw<Tale>(NO_TALE);

  function rewind(): void {
    lab = setUp(demo);
    if (picture) picture = drawn();
    motion.clear();
    values = knobs.map(start);
    broken = false;
    paused = false;
    told = 0;
    invalidate();
  }

  function use(k: number, to: number | boolean | string): void {
    values[k] = to;
    turn(lab, knobs[k]!, to);
    picture?.refresh();
    paused = false;
    // (What it does should be said at once.)
    told = 0;
    invalidate();
  }

  // ------------------------------------------------------------------ time

  let canvas: HTMLCanvasElement;
  let seen = false;
  let raf = 0;
  let last = 0;
  /** How much of the time a slow computer has to leave out. */
  let ease = 1;
  /** A step should not take longer than this (ms), or the page stops being smooth. */
  const BUDGET = 9;
  let live: LiveFrame | null = null;
  /** When the words were last renewed: numbers that change all the time can't be read. */
  let told = 0;
  const TELL_EVERY = 250;

  function invalidate(): void {
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function step(dt: number): void {
    const began = performance.now();
    lab.run(dt * speed * ease);
    ease = performance.now() - began > BUDGET ? Math.max(0.05, ease * 0.8) : Math.min(1, ease * 1.04);
    live = liveFrame(lab.frame, lab.netlist);
    if (lab.broken.length && !broken) {
      broken = true;
      picture?.refresh();
      for (const b of lab.broken) picture?.pop(b.part);
    }
    const still = settings.reducedMotion;
    if (!still) motion.tick(dt);
    const dots = settings.data.currentDots;
    picture?.advance(live, still || !dots ? null : dt, settings.data.flow === 'electron', speed);
  }

  function frame(now: number): void {
    raf = 0;
    if (!seen && live) {
      last = 0;
      return;
    }
    if (!paused || !live) {
      step(last ? Math.min(0.05, Math.max(0.001, (now - last) / 1000)) : 1 / 60);
      last = now;
      invalidate();
    } else last = 0;
    draw();
    if (now - told < TELL_EVERY) return;
    told = now;
    const next = speak();
    if (!sameTale(next, words)) words = next;
  }

  function speak(): Tale {
    if (!closeUp || !live) return { ...NO_TALE, now: say?.(lab) ?? '' };
    return tell(closeUp, insideOf(lab.part(inside!), live, motion, true, lab.netlist));
  }

  // ------------------------------------------------------------------ the picture

  let width = $state(0);

  function draw(): void {
    const ctx = canvas?.getContext('2d', { alpha: false });
    if (!ctx || !width || !live) return;
    const dpr = Math.max(1, Math.min(4, window.devicePixelRatio || 1));
    const wide = Math.round(width * dpr);
    const colours = settings.data.voltageColors;
    if (closeUp) {
      const scale = Math.max(1, Math.min(Math.floor(wide / W), Math.round(4 * dpr)));
      resize(W * scale, H * scale, dpr);
      drawInside(
        ctx,
        closeUp,
        insideOf(lab.part(inside!), live, motion, colours, lab.netlist),
        motion,
        scale,
      );
    } else if (picture) {
      const [zoom, height] = picture.size(wide, 24 * dpr);
      resize(wide, height, dpr);
      const style = {
        volts: colours,
        dots: settings.data.currentDots,
        electrons: settings.data.flow === 'electron',
        speed,
      };
      picture.draw(ctx, { width: wide, height, live, zoom, style });
    }
  }

  function resize(w: number, h: number, dpr: number): void {
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${w / dpr}px`;
    canvas.style.height = `${h / dpr}px`;
  }

  $effect(() => {
    void width;
    void settings.data.voltageColors;
    void settings.data.currentDots;
    void settings.data.flow;
    void paused;
    invalidate();
  });

  onMount(() => {
    const watch = new IntersectionObserver((entries) => {
      seen = entries.at(-1)!.isIntersecting;
      if (seen) invalidate();
    });
    watch.observe(canvas);
    const off = onPaletteChange(invalidate);
    return () => {
      watch.disconnect();
      off();
      cancelAnimationFrame(raf);
    };
  });
</script>

<figure aria-label="Try it: {title}">
  <div class="picture" bind:clientWidth={width}>
    <canvas bind:this={canvas} width="640" height="352" aria-hidden="true"></canvas>
  </div>
  <figcaption>
    <div class="words">
      <button
        class="btn btn-sm btn-icon"
        aria-label={paused ? 'Go on' : 'Pause'}
        title={paused ? 'Go on' : 'Pause'}
        onclick={() => (paused = !paused)}
      >
        <Icon name={paused ? 'play' : 'pause'} size={16} />
      </button>
      {#if words.title}<h3>{words.title}</h3>{/if}
      <p>{keepUnits(words.now)}</p>
      {#if words.sum}<p class="sum">{keepUnits(words.sum)}</p>{/if}
    </div>
    {#if broken}
      <button class="btn btn-sm btn-primary again" onclick={rewind}>
        <Icon name="reset" size={16} /> Something broke. Start again
      </button>
    {/if}
    {#each knobs as knob, k (knob.label)}
      <KnobRow {knob} value={values[k]!} onturn={(to) => use(k, to)} />
    {/each}
    {#if closeUp}
      <details>
        <summary>What you see here</summary>
        <p>{words.about}</p>
        <Signs signs={closeUp.signs} />
      </details>
    {/if}
  </figcaption>
</figure>

<style>
  figure {
    margin: 0;
    background: var(--ui-panel);
    border: 2px solid var(--ui-panel-hi);
    box-shadow: 4px 4px 0 0 var(--c0);
  }
  .picture {
    display: flex;
    justify-content: center;
    background: var(--c0);
    overflow: hidden;
  }
  canvas {
    display: block;
    max-width: 100%;
  }
  figcaption {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 14px 12px;
  }
  h3 {
    margin: 0 0 4px;
    font-family: var(--font-body);
    font-size: 18px;
    line-height: 1.2;
    color: var(--ui-accent);
  }
  /* (The words change all the time. The knobs below shouldn't jump about for that.) */
  .words {
    min-height: 3.2em;
  }
  .words .btn {
    float: right;
    margin: 0 0 4px 12px;
  }
  .words p {
    margin: 0;
    line-height: 1.35;
  }
  .words .sum {
    clear: both;
    margin-top: 6px;
    padding: 4px 10px;
    background: var(--c0);
    border-left: 4px solid var(--c9);
    font-family: var(--font-mono);
    font-size: 1.12em;
    line-height: 1.2;
  }
  .again {
    align-self: flex-start;
  }
  details p {
    margin: 6px 0 0;
    font-size: 16px;
    color: var(--ui-text-dim);
  }
  summary {
    cursor: pointer;
    font-size: 16px;
    color: var(--ui-text-dim);
  }
</style>
