<script lang="ts">
  import { doc } from '../state/doc.svelte';
  import { findNet, pointed } from '../state/pointed.svelte';
  import { problems } from '../state/problems.svelte';
  import { settings } from '../state/settings.svelte';
  import { sim } from '../state/sim.svelte';
  import { onPaletteChange } from '../../styles/tokens';
  import { netText } from '../bench/readings';
  import { captionRoom, drawSheet, pickSheet, sheetSegments } from '../schematic/draw';
  import { layoutSheet, sheetKey, type Sheet } from '../schematic/layout';
  import { forgetSymbols } from '../schematic/symbols';
  import DiagramCanvas, { type DiagramFrame } from './DiagramCanvas.svelte';
  import type { DiagramController } from './diagram.svelte';

  interface Props {
    controller: DiagramController;
  }
  let { controller: ctl }: Props = $props();

  /** While the power is on, the circuit that is running (an edit takes a moment to get there). */
  const nl = $derived(sim.live?.netlist ?? doc.netlist);
  const room = $derived((void doc.version, captionRoom(doc.scene)));

  // The drawing only changes when something is joined differently, or gets a longer name.
  let made: { key: string; sheet: Sheet } | null = null;
  const sheet = $derived.by(() => {
    if (!nl) return null;
    const key = sheetKey(nl, room);
    if (made?.key !== key) made = { key, sheet: layoutSheet(nl, room) };
    return made.sheet;
  });
  const segments = $derived(sheet && sim.live ? sheetSegments(sheet, sim.live) : []);
  const empty = $derived(!sheet?.units.length);

  $effect(() => {
    if (!sheet || !nl) return;
    ctl.show({
      netlist: nl,
      bounds: sheet.units.length ? sheet.bounds : null,
      parts: [...new Set(sheet.units.map((u) => u.unit.id))],
      find: (id) => {
        const u = sheet.units.find((q) => q.unit.id === id);
        return u ? { x: u.x - u.unit.hw, y: u.y, w: 2 * u.unit.hw, h: u.h } : null;
      },
      pick: (x, y) => {
        const hit = pickSheet(sheet, room, x, y);
        if (!hit) return null;
        return hit.kind === 'part'
          ? { part: sheet.units[hit.unit]!.unit.id }
          : { net: sheet.lines[hit.line]!.net };
      },
    });
  });

  $effect(() => onPaletteChange(forgetSymbols));

  function draw(ctx: CanvasRenderingContext2D, f: DiagramFrame): void {
    if (!sheet || !nl) return;
    drawSheet(ctx, {
      ...f,
      sheet,
      netlist: nl,
      scene: doc.scene,
      selection: doc.selection,
      hover: { part: pointed.part, net: findNet(nl, pointed.net) },
      resistors: settings.data.resistors,
      badges: problems.badges,
      live: sim.live && {
        frame: sim.live,
        segments,
        flow: f.flow,
        style: {
          volts: settings.data.voltageColors,
          dots: settings.data.currentDots,
          electrons: settings.data.flow === 'electron',
          clock: f.clock,
          speed: sim.speed,
        },
      },
    });
  }

  const summary = $derived(
    !sheet || !nl || empty
      ? 'Nothing to draw yet.'
      : sheet.lines.map((l) => netText(nl, l.net)).join(' ') || 'No part is connected to another.',
  );
</script>

<DiagramCanvas
  controller={ctl}
  label="Schematic. Arrow keys move the picture, plus and minus zoom, [ and ] visit each part, Enter opens its settings."
  {summary}
  {draw}
  {segments}
  watch={[sheet, settings.data.resistors, problems.badges]}
>
  {#if empty}
    <p class="empty">
      <b>Nothing to draw yet</b>
      Put a few parts on the bench and wire them up: their schematic appears here.
    </p>
  {/if}
</DiagramCanvas>

<style>
  .empty {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 8px;
    margin: 0;
    padding: 24px;
    text-align: center;
    pointer-events: none;
  }
  .empty b {
    font-family: var(--font-head);
    font-size: 12px;
    font-weight: normal;
    color: var(--ui-accent);
  }
</style>
