<script lang="ts">
  import { onMount } from 'svelte';
  import { onPaletteChange } from '../../styles/tokens';
  import type { BenchController } from '../bench/controller.svelte';
  import { Flow, segments } from '../bench/live';
  import { readingAt } from '../bench/readings';
  import { render, type LiveDraw } from '../bench/render';
  import { pace, Smoke, smoking } from '../bench/smoke';
  import Tip from '../components/Tip.svelte';
  import { doc } from '../state/doc.svelte';
  import { finger } from '../state/finger';
  import { findNet, pointed } from '../state/pointed.svelte';
  import { problems } from '../state/problems.svelte';
  import { settings } from '../state/settings.svelte';
  import { sim } from '../state/sim.svelte';

  interface Props {
    controller: BenchController;
  }
  let { controller: ctl }: Props = $props();

  let wrap: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null = null;
  let raf = 0;
  let dpr = 1;

  /** Where the current dots are (carried from frame to frame). */
  const flow = new Flow();
  /** Smoke in the air, and the flashes of parts that pop. */
  const smoke = new Smoke();
  /** Real time since the bench was switched on (for blinks and wobbles). */
  let clock = 0;
  let lastTick = 0;

  /** The paths current takes in the latest frame. */
  const segs = $derived(sim.live ? segments(doc.scene, sim.live) : []);
  const burning = $derived(sim.live ? smoking(doc.scene, sim.live) : []);

  /** What the pointer is on in the schematic, among the charges or in the narrator's words. */
  const lit = $derived.by(() => {
    if (!pointed.from || pointed.from === 'bench') return null;
    const nl = doc.netlist;
    const net = nl && findNet(nl, pointed.net);
    if (!nl || net === null) return { part: pointed.part, strips: [], wires: new Set<string>() };
    const strips = nl.nets[net]!.points.flatMap(([x, y]) => doc.scene.hole(x, y)?.strip ?? []);
    const wires = [...nl.wireNet].flatMap(([id, k]) => (k === net ? [id] : []));
    return { part: null, strips: [...new Set(strips)], wires: new Set(wires) };
  });

  function invalidate(): void {
    if (!raf && typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(frame);
  }

  function frame(now: number): void {
    raf = 0;
    const dt = lastTick ? Math.min(0.1, (now - lastTick) / 1000) : 0;
    lastTick = now;
    const live = sim.live;
    if (live) {
      clock += dt;
      const animate = sim.running && !settings.reducedMotion;
      if (animate && settings.data.currentDots) flow.advance(segs, dt, settings.data.flow === 'electron');
      if (animate) smoke.advance(burning, dt * pace(sim.speed));
      else smoke.still(burning, !settings.reducedMotion);
      // Keep drawing while the circuit runs: the dots, the glows and the motors move.
      if (animate) invalidate();
    } else {
      clock = 0;
      lastTick = 0;
    }
    if (!ctx || ctl.width <= 0 || ctl.height <= 0) return;
    const liveDraw: LiveDraw | null = live
      ? {
          frame: live,
          segments: segs,
          flow,
          smoke,
          style: {
            volts: settings.data.voltageColors,
            dots: settings.data.currentDots,
            electrons: settings.data.flow === 'electron',
            clock,
            speed: sim.speed,
          },
        }
      : null;
    render(ctx, {
      scene: doc.scene,
      camera: ctl.camera,
      width: ctl.width,
      height: ctl.height,
      dpr,
      selection: doc.selection,
      overlay: ctl.overlay,
      lit,
      badges: problems.badges,
      labels: settings.data.labels,
      minimap: settings.data.minimap,
      live: liveDraw,
    });
  }

  function resize(): void {
    const r = wrap.getBoundingClientRect();
    dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    // Much more or much less room, because another view came beside it or went: fit it in again.
    if (ctl.width > 0 && r.width > 0 && Math.abs(Math.log(r.width / ctl.width)) > 0.35) ctl.pendingFit = true;
    ctl.resize(Math.round(r.width), Math.round(r.height));
    canvas.width = Math.round(ctl.width * dpr);
    canvas.height = Math.round(ctl.height * dpr);
    if (ctl.pendingFit && ctl.width > 0 && ctl.height > 0) {
      ctl.pendingFit = false;
      ctl.fit();
    }
    invalidate();
  }

  // Redraw whenever anything the picture depends on changes.
  $effect(() => {
    void doc.version;
    void doc.selection;
    void problems.badges;
    void settings.data.minimap;
    void settings.data.labels;
    void settings.data.theme;
    void settings.data.voltageColors;
    void settings.data.currentDots;
    void settings.data.flow;
    void sim.live;
    void lit;
    ctl.overlayMinimap = settings.data.minimap;
    invalidate();
  });

  $effect(() => {
    if (sim.powered) return;
    flow.clear();
    smoke.clear();
  });

  // A circuit was loaded while the canvas is already showing: fit it.
  $effect(() => {
    void doc.loads;
    if (ctl.pendingFit && ctl.width > 0) {
      ctl.pendingFit = false;
      ctl.fit();
    }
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
    const offPalette = onPaletteChange(() => invalidate());
    const pop = (part: string) => smoke.pop(part);
    sim.onbreak.add(pop);
    window.addEventListener('resize', resize);
    return () => {
      ro.disconnect();
      canvas.removeEventListener('wheel', wheel);
      offPalette();
      sim.onbreak.delete(pop);
      window.removeEventListener('resize', resize);
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      ctl.onFrame = null;
    };
  });

  function down(e: PointerEvent): void {
    canvas.focus({ preventScroll: true });
    try {
      if (e.pointerType !== 'mouse' || e.button === 0) canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // The pointer is already gone (released before this handler ran): nothing to capture.
    }
    ctl.pointerDown(e);
  }

  /** Numbers that change all the time can't be read: new ones come this often (ms). */
  const READ_EVERY = 200;
  /** What a meter would say about the thing the tooltip is about. */
  let reading = $state('');
  let read = { tip: null as typeof ctl.tip, at: 0 };
  $effect(() => {
    const { tip } = ctl;
    const { live } = sim;
    const now = performance.now();
    if (tip === read.tip && live && sim.running && now - read.at < READ_EVERY) return;
    read = { tip, at: now };
    reading = tip && live ? readingAt(doc.scene, live, tip.pick) : '';
  });

  const selectionText = $derived.by(() => {
    const s = doc.selection;
    const n = s.parts.size + s.wires.size + s.notes.size;
    if (!n) return 'Nothing selected.';
    const id = doc.selectedPart;
    if (id) return `Selected ${doc.scene.labels.get(id) ?? 'a part'}.`;
    return `${n} items selected.`;
  });
</script>

<svelte:window onpointerdown={(e) => e.target !== canvas && ctl.elsewhere()} />

<div class="bench" bind:this={wrap}>
  <!-- A keyboard-driven drawing surface: "application" tells screen readers to pass keys through. -->
  <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
  <canvas
    bind:this={canvas}
    tabindex="0"
    role="application"
    aria-label="Workbench. Drag parts from the drawer, drag from a hole to run a wire. Arrow keys move the selection, R turns it, [ and ] visit each part, Delete removes."
    aria-describedby="bench-status"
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
  {#if doc.circuit.parts.length === 0 && !ctl.placing}
    <div class="empty" aria-hidden="true">
      <p class="big">An empty bench</p>
      <p>Drag a <b>Breadboard</b> and a <b>Battery</b> out of the drawer to get started.</p>
      {#if finger.current}
        <p class="muted">Two fingers move and enlarge the bench</p>
      {:else}
        <p class="muted">Scroll or pinch to zoom · drag the mat with <kbd>Space</kbd> held to pan</p>
      {/if}
    </div>
  {/if}
  <p id="bench-status" class="sr-only" aria-live="polite">{selectionText}</p>
</div>

<style>
  .bench {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: var(--ui-bench);
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    image-rendering: pixelated;
    outline: none;
  }
  canvas:focus-visible {
    box-shadow: inset 0 0 0 2px var(--ui-focus);
  }
  .empty {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    text-align: center;
    pointer-events: none;
    color: var(--ui-text);
    padding: 24px;
  }
  .empty p {
    margin: 4px 0;
    text-shadow: 2px 2px 0 var(--c0);
  }
  .empty .big {
    font-family: var(--font-head);
    font-size: 14px;
    color: var(--ui-accent);
    margin-bottom: 12px;
  }
</style>
