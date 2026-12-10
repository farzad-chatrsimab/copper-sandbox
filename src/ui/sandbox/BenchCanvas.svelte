<script lang="ts">
  import { onMount } from 'svelte';
  import { onPaletteChange } from '../../styles/tokens';
  import type { BenchController } from '../bench/controller.svelte';
  import { render } from '../bench/render';
  import { doc } from '../state/doc.svelte';
  import { settings } from '../state/settings.svelte';

  interface Props {
    controller: BenchController;
  }
  let { controller: ctl }: Props = $props();

  let wrap: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null = null;
  let raf = 0;
  let dpr = 1;

  /** Parts with problems get a badge: red for errors, amber for warnings. */
  const badges = $derived.by(() => {
    const map = new Map<string, 'error' | 'warning'>();
    for (const d of doc.diagnostics) {
      if (d.severity === 'info') continue;
      for (const id of d.parts ?? []) {
        if (d.severity === 'error') map.set(id, 'error');
        else if (!map.has(id)) map.set(id, 'warning');
      }
    }
    return map;
  });

  function invalidate(): void {
    if (!raf && typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(frame);
  }

  function frame(): void {
    raf = 0;
    if (!ctx || ctl.width <= 0 || ctl.height <= 0) return;
    render(ctx, {
      scene: doc.scene,
      camera: ctl.camera,
      width: ctl.width,
      height: ctl.height,
      dpr,
      selection: doc.selection,
      overlay: ctl.overlay,
      badges,
      labels: settings.data.labels,
      minimap: settings.data.minimap,
    });
  }

  function resize(): void {
    const r = wrap.getBoundingClientRect();
    dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    ctl.width = Math.round(r.width);
    ctl.height = Math.round(r.height);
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
    void badges;
    void settings.data.minimap;
    void settings.data.labels;
    void settings.data.theme;
    ctl.overlayMinimap = settings.data.minimap;
    invalidate();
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
    window.addEventListener('resize', resize);
    return () => {
      ro.disconnect();
      canvas.removeEventListener('wheel', wheel);
      offPalette();
      window.removeEventListener('resize', resize);
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      ctl.onFrame = null;
    };
  });

  function down(e: PointerEvent): void {
    canvas.focus({ preventScroll: true });
    if (e.pointerType !== 'mouse' || e.button === 0) canvas.setPointerCapture?.(e.pointerId);
    ctl.pointerDown(e);
  }

  const selectionText = $derived.by(() => {
    const s = doc.selection;
    const n = s.parts.size + s.wires.size + s.notes.size;
    if (!n) return 'Nothing selected.';
    const id = doc.selectedPart;
    if (id) return `Selected ${doc.scene.labels.get(id) ?? 'a part'}.`;
    return `${n} items selected.`;
  });
</script>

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
    ondblclick={(e) => ctl.doubleClick(e)}
    oncontextmenu={(e) => e.preventDefault()}
  ></canvas>
  {#if ctl.tip}
    <div class="tip" style:left="{ctl.tip.x + 14}px" style:top="{ctl.tip.y + 18}px" role="tooltip">
      {ctl.tip.text}
    </div>
  {/if}
  {#if doc.circuit.parts.length === 0 && !ctl.placing}
    <div class="empty" aria-hidden="true">
      <p class="big">An empty bench</p>
      <p>Drag a <b>Breadboard</b> and a <b>Battery</b> out of the drawer to get started.</p>
      <p class="muted">Scroll or pinch to zoom · drag the mat with <kbd>Space</kbd> held to pan</p>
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
  .tip {
    position: absolute;
    max-width: 340px;
    padding: 4px 8px;
    background: var(--c0);
    color: var(--ui-text);
    border: 2px solid var(--ui-border);
    font-size: 16px;
    pointer-events: none;
    z-index: 5;
    box-shadow: 3px 3px 0 0 rgb(0 0 0 / 0.5);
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
