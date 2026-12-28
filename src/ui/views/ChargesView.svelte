<script lang="ts">
  import { Flow, flagText } from '../bench/live';
  import { netText } from '../bench/readings';
  import { boundsOf, drawLand, landSegments, outline, pickLand, piecesOf, ROOM } from '../charges/draw';
  import type { Piece } from '../charges/pieces';
  import { Relief, tall } from '../charges/relief';
  import { taleOf } from '../charges/tales';
  import { terrainKey, terrainOf, type Terrain } from '../charges/terrain';
  import Icon from '../components/Icon.svelte';
  import { doc } from '../state/doc.svelte';
  import { findNet, pointed } from '../state/pointed.svelte';
  import { problems } from '../state/problems.svelte';
  import { settings } from '../state/settings.svelte';
  import { sim } from '../state/sim.svelte';
  import DiagramCanvas, { type DiagramFrame } from './DiagramCanvas.svelte';
  import { LARGEST, type DiagramController } from './diagram.svelte';

  interface Props {
    controller: DiagramController;
  }
  let { controller: ctl }: Props = $props();

  /** The buttons at the top and the line of text at the bottom (px). */
  const INSET = { top: 40, bottom: 28 };

  /** While the power is on, the circuit that is running (an edit takes a moment to get there). */
  const nl = $derived(sim.live?.netlist ?? doc.netlist);

  // What stands where only changes when something is joined differently.
  let made: { key: string; terrain: Terrain } | null = null;
  const terrain = $derived.by(() => {
    if (!nl) return null;
    const key = terrainKey(nl);
    if (made?.key !== key) made = { key, terrain: terrainOf(nl) };
    return made.terrain;
  });
  const empty = $derived(!terrain?.stands.length);
  const electrons = $derived(settings.data.flow === 'electron');

  /** How high everything is: it moves from frame to frame. */
  const relief = new Relief();
  const still = new Flow();
  let last = 0;

  /** The parts as they are now. */
  function pieces(clock = 0, flow = still): (Piece | null)[] {
    if (!terrain || !nl) return [];
    return piecesOf(terrain, relief, doc.scene, nl, moment(clock, flow));
  }
  const moment = (clock: number, flow: Flow) =>
    sim.live && {
      frame: sim.live,
      flow,
      style: {
        volts: settings.data.voltageColors,
        dots: settings.data.currentDots,
        electrons,
        clock,
        speed: sim.speed,
      },
    };
  const segments = $derived(terrain && sim.live ? landSegments(terrain, relief, pieces()) : []);
  const part = (id: string): Piece | null => pieces().find((c) => c?.s.unit.id === id) ?? null;

  $effect(() => {
    if (!terrain || !nl) return;
    const { w, h } = ctl.size;
    relief.h = tall(terrain, { w, h: h - INSET.top - INSET.bottom }, ROOM, LARGEST);
    ctl.show({
      netlist: nl,
      bounds: terrain.stands.length ? boundsOf(terrain, relief) : null,
      inset: INSET,
      parts: [...new Set(terrain.stands.map((s) => s.unit.id))],
      find: (id) => {
        const c = part(id);
        return c && outline(c);
      },
      pick: (x, y) => pickLand(terrain, relief, pieces(), x, y),
      tell: (id) => {
        const c = part(id);
        return c ? taleOf(c) : '';
      },
    });
  });

  function draw(ctx: CanvasRenderingContext2D, f: DiagramFrame): boolean {
    if (!terrain || !nl) return false;
    const now = performance.now();
    // After a break it doesn't have to catch up on anything.
    const seconds = Math.min(0.05, (now - last) / 1000);
    last = now;
    const moving = relief.settle(terrain, sim.live, electrons, settings.reducedMotion ? null : seconds);
    drawLand(ctx, {
      ...f,
      terrain,
      relief,
      netlist: nl,
      scene: doc.scene,
      selection: doc.selection,
      hover: { part: pointed.part, net: findNet(nl, pointed.net) },
      badges: problems.badges,
      live: moment(f.clock, f.flow),
    });
    return moving;
  }

  const summary = $derived.by(() => {
    if (!terrain || !nl || empty) return 'Nothing to show yet.';
    const { live } = sim;
    if (!live) return 'The power is off, so nothing has a height yet.';
    return terrain.levels
      .map((l) => ({ l, v: live.frame.vAvg[l.net] ?? 0 }))
      .sort((a, b) => b.v - a.v)
      .map(({ l }) => `${flagText(live, l.net)}: ${netText(nl, l.net)}`)
      .join(' ');
  });
</script>

<DiagramCanvas
  controller={ctl}
  label="Charges, as a landscape in which height is voltage. Arrow keys move the picture, plus and minus zoom, [ and ] visit each part, Enter opens its settings."
  {summary}
  {draw}
  {segments}
  watch={[terrain, electrons, problems.badges]}
>
  {#if empty}
    <div class="note">
      <b>Nothing to show yet</b>
      <p>Put a battery on the bench and wire something to it: its charges appear here.</p>
    </div>
  {:else if !sim.powered}
    <div class="note low">
      <b>The power is off</b>
      <p>Height is voltage here, and without power there is none. Switch it on to see charges lifted up.</p>
      <button class="btn btn-sm btn-primary" onclick={() => sim.togglePower()}>
        <Icon name="power" size={16} /> Power on
      </button>
    </div>
  {:else}
    <p class="legend">
      {#if electrons}
        <b>Lower is a higher voltage.</b> Electrons are negative, so they fall towards +.
      {:else}
        <b>Height is voltage.</b> The battery lifts charges up, and they come down through the parts.
      {/if}
    </p>
  {/if}
</DiagramCanvas>

<style>
  .note {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 8px;
    padding: 24px;
    text-align: center;
    pointer-events: none;
  }
  .note.low {
    inset: auto 0 0;
    padding: 12px 24px;
    background: rgb(0 0 0 / 0.55);
  }
  .note p {
    margin: 0;
  }
  .note b {
    font-family: var(--font-head);
    font-size: 12px;
    font-weight: normal;
    color: var(--ui-accent);
  }
  .note .btn {
    pointer-events: auto;
  }
  .legend {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    margin: 0;
    padding: 6px 12px;
    font-size: 16px;
    text-align: center;
    color: var(--ui-text-dim);
    pointer-events: none;
  }
  .legend b {
    font-weight: normal;
    color: var(--ui-text);
  }
  @container (max-height: 260px) {
    .legend {
      display: none;
    }
  }
</style>
