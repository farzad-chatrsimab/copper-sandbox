<script lang="ts" module>
  import type { Camera } from '../bench/camera';
  import type { Flow } from '../bench/live';

  /** What a drawing needs to know about the screen it is on. */
  export interface DiagramFrame {
    camera: Camera;
    width: number;
    height: number;
    dpr: number;
    /** Where the dots of the current are. */
    flow: Flow;
    /** Real time since power on (for things that blink or wobble). */
    clock: number;
  }
</script>

<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { onPaletteChange } from '../../styles/tokens';
  import { Flow as Dots, type Segment } from '../bench/live';
  import { readingAt, voltageText } from '../bench/readings';
  import { doc } from '../state/doc.svelte';
  import { pointed } from '../state/pointed.svelte';
  import { settings } from '../state/settings.svelte';
  import { sim } from '../state/sim.svelte';
  import Tip from '../components/Tip.svelte';
  import type { DiagramController } from './diagram.svelte';

  interface Props {
    controller: DiagramController;
    /** What this is, for people who can't see it, and what it says. */
    label: string;
    summary: string;
    /** Draws one frame. True when something is still on its way, so that there have to be more. */
    draw: (ctx: CanvasRenderingContext2D, frame: DiagramFrame) => boolean | void;
    /** The paths of the current's dots. */
    segments: Segment[];
    /** Whatever else the picture depends on. */
    watch: unknown;
    /** Shown on top of it (a legend, a message). */
    children?: Snippet;
  }
  let { controller: ctl, label, summary, draw, segments, watch, children }: Props = $props();

  let wrap: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null = null;
  let raf = 0;
  let dpr = 1;
  let clock = 0;
  let last = 0;
  const flow = new Dots();

  function invalidate(): void {
    if (!raf && typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(frame);
  }

  function frame(now: number): void {
    raf = 0;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (!sim.live) {
      clock = 0;
      last = 0;
    } else if (sim.running && !settings.reducedMotion) {
      clock += dt;
      if (settings.data.currentDots) flow.advance(segments, dt, settings.data.flow === 'electron');
      invalidate();
    }
    if (!ctx || ctl.width <= 0 || ctl.height <= 0) return;
    if (draw(ctx, { camera: ctl.camera, width: ctl.width, height: ctl.height, dpr, flow, clock }))
      invalidate();
  }

  function resize(): void {
    const r = wrap.getBoundingClientRect();
    dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const [w, h] = [Math.round(r.width), Math.round(r.height)];
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctl.resize(w, h);
    invalidate();
  }

  $effect(() => {
    void watch;
    void doc.version;
    void doc.selection;
    void pointed.part;
    void pointed.net;
    void settings.data.theme;
    void settings.data.voltageColors;
    void settings.data.currentDots;
    void settings.data.flow;
    void sim.live;
    invalidate();
  });

  $effect(() => {
    if (!sim.powered) flow.clear();
  });

  onMount(() => {
    ctx = canvas.getContext('2d', { alpha: false });
    ctl.attach(canvas);
    ctl.onFrame = invalidate;
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    const wheel = (e: WheelEvent) => ctl.wheel(e);
    canvas.addEventListener('wheel', wheel, { passive: false });
    const offPalette = onPaletteChange(invalidate);
    return () => {
      ro.disconnect();
      canvas.removeEventListener('wheel', wheel);
      offPalette();
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      ctl.onFrame = null;
      ctl.pointerLeave();
    };
  });

  function down(e: PointerEvent): void {
    canvas.focus({ preventScroll: true });
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // The pointer is already gone: nothing to capture.
    }
    ctl.pointerDown(e);
  }

  /** Numbers that change all the time can't be read: new ones come this often (ms). */
  const READ_EVERY = 200;
  let reading = $state('');
  let read = { tip: null as typeof ctl.tip, at: 0 };
  $effect(() => {
    const { tip } = ctl;
    const { live } = sim;
    const now = performance.now();
    if (tip === read.tip && live && sim.running && now - read.at < READ_EVERY) return;
    read = { tip, at: now };
    const spot = tip?.spot;
    reading =
      !live || !spot
        ? ''
        : 'part' in spot
          ? readingAt(doc.scene, live, { kind: 'part', part: spot.part })
          : voltageText(live, spot.net);
  });
</script>

<svelte:window onpointerdown={(e) => e.target !== canvas && ctl.elsewhere()} />

<div class="diagram" bind:this={wrap}>
  <!-- A keyboard-driven drawing: "application" tells screen readers to pass keys through. -->
  <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
  <canvas
    bind:this={canvas}
    tabindex="0"
    role="application"
    aria-label={label}
    aria-describedby="diagram-summary"
    style:cursor={ctl.cursor}
    onpointerdown={down}
    onpointermove={(e) => ctl.pointerMove(e)}
    onpointerup={(e) => ctl.pointerUp(e)}
    onpointercancel={(e) => ctl.pointerCancel(e)}
    onpointerleave={() => ctl.pointerLeave()}
    onclick={() => ctl.clicked()}
    ondblclick={(e) => ctl.doubleClick(e)}
    oncontextmenu={(e) => e.preventDefault()}
  ></canvas>
  {#if ctl.tip}
    <Tip {...ctl.tip} {reading} width={ctl.width} height={ctl.height} />
  {/if}
  {@render children?.()}
  <p id="diagram-summary" class="sr-only">{summary}</p>
</div>

<style>
  .diagram {
    container-type: size;
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: var(--ui-panel);
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    outline: none;
  }
  canvas:focus-visible {
    box-shadow: inset 0 0 0 2px var(--ui-focus);
  }
</style>
