<script lang="ts">
  import { times } from '../../content/story/phrases';
  import { formatSI, legName, type PartInstance } from '../../engine';
  import { ampsText as showAmps, clampedWire, NO_AMPS, wireAmps } from '../bench/live';
  import { NO_WATTS, voltsText } from '../bench/readings';
  import { doc } from '../state/doc.svelte';
  import { sim } from '../state/sim.svelte';

  interface Props {
    part: PartInstance;
  }
  let { part }: Props = $props();

  interface Row {
    label: string;
    value: string;
    hint?: string;
  }

  /** How each reading a part reports is named and shown. */
  const READOUTS: Record<string, { label: string; show: (v: number) => string } | null> = {
    amps: null, // shown as the current through it
    volts: { label: 'Voltage across', show: (v) => formatSI(v, 'V') },
    ohms: { label: 'Resistance now', show: (v) => formatSI(v, 'Ω') },
    joules: { label: 'Energy stored', show: (v) => formatSI(v, 'J') },
    rpm: { label: 'Speed', show: (v) => `${Math.round(v).toLocaleString()} rpm` },
    angle: null,
    soc: { label: 'Charge left', show: (v) => `${Math.round(v * 100)} %` },
    emf: { label: 'Voltage inside', show: (v) => formatSI(v, 'V') },
    kelvin: { label: 'Filament', show: (v) => `${Math.round(v - 273.15).toLocaleString()} °C` },
    glow: { label: 'Glow', show: (v) => `${Math.round(v * 100)} %` },
    celsius: { label: 'Temperature', show: (v) => `${Math.round(v)} °C` },
    smoke: null, // you see it on the bench
    heat: { label: 'Fuse heat', show: (v) => `${Math.round(Math.min(1, v) * 100)} % of melting` },
    blown: { label: 'Blown', show: (v) => (v ? 'Yes' : 'No') },
    energized: { label: 'Coil pulled in', show: (v) => (v ? 'Yes: the contacts switched' : 'No') },
    pressed: { label: 'Pressed', show: (v) => (v ? 'Yes' : 'No') },
    ic: { label: 'Collector current', show: (v) => formatSI(v, 'A') },
    ib: { label: 'Base current', show: (v) => formatSI(v, 'A') },
    vce: { label: 'Collector to emitter', show: (v) => formatSI(v, 'V') },
    vbe: { label: 'Base to emitter', show: (v) => formatSI(v, 'V') },
    id: { label: 'Drain current', show: (v) => formatSI(v, 'A') },
    vgs: { label: 'Gate to source', show: (v) => formatSI(v, 'V') },
    limiting: { label: 'Holding the current back', show: (v) => (v ? 'Yes: it is at its limit' : 'No') },
    regulated: null, // the same as at its output
    tripped: { label: 'Switched itself off', show: (v) => (v ? 'Yes: too hot' : 'No') },
    high: { label: 'Its output is', show: (v) => (v ? 'High' : 'Low') },
    signal: null,
    most: { label: 'This light lets through about', show: (v) => formatSI(v, 'A') },
    vds: { label: 'Drain to source', show: (v) => formatSI(v, 'V') },
    phase: null, // the dot on its little screen
    blinks: { label: 'Goes on and off', show: (v) => times(v) },
    hz: { label: 'Its note', show: (v) => (v ? formatSI(v, 'Hz') : 'Silent') },
    loud: { label: 'Loudness', show: (v) => `${Math.round(v * 100)} %` },
    square: null,
  };

  const rows = $derived.by((): Row[] => {
    const live = sim.live;
    if (!live) return [];
    const i = live.netlist.partIndex.get(part.id);
    if (i === undefined) return [];
    const p = live.netlist.parts[i]!;
    const out: Row[] = [];
    // (These two show what they measure in a panel of their own.)
    if (p.type === 'meter' || p.type === 'scope') return [];
    if (p.type === 'flag') {
      const v = sim.joined(part.id, 0) ? sim.legVoltage(part.id, 0) : null;
      return [{ label: 'Voltage here', value: v === null ? 'It touches nothing' : voltsText(v) }];
    }
    if (p.type === 'clamp') {
      const wire = clampedWire(doc.scene, part);
      const amps = wire === null ? null : wireAmps(live, doc.scene, wire);
      return [
        { label: 'Current in the wire', value: amps === null ? 'It is not around a wire' : showAmps(amps) },
      ];
    }
    const legs = p.legs;
    const nameOf = (j: number) => legName(legs[j]!.label);
    if (legs.length === 2 && p.type !== 'ground') {
      const v0 = sim.legVoltage(part.id, 0);
      const v1 = sim.legVoltage(part.id, 1);
      if (v0 !== null && v1 !== null && !('volts' in (live.frame.readouts[part.id] ?? {})))
        out.push({ label: 'Voltage across', value: formatSI(v0 - v1, 'V') });
      const amps = sim.legCurrent(part.id, 0) ?? 0;
      out.push({
        label: 'Current through',
        value: showAmps(amps),
        ...(Math.abs(amps) < NO_AMPS ? {} : { hint: `In at the ${nameOf(amps > 0 ? 0 : 1)}` }),
      });
    } else {
      legs.forEach((_, j) => {
        const v = sim.legVoltage(part.id, j);
        const amps = sim.legCurrent(part.id, j) ?? 0;
        out.push({
          label: legs[j]!.label.split(' (')[0]!,
          value:
            `${v === null ? '–' : formatSI(v, 'V')} · ${showAmps(amps)} ${Math.abs(amps) < NO_AMPS ? '' : amps > 0 ? 'in' : 'out'}`.trim(),
        });
      });
    }
    for (const [k, v] of Object.entries(live.frame.readouts[part.id] ?? {})) {
      const spec = READOUTS[k];
      if (spec === null || !Number.isFinite(v) || (k === 'blinks' && !v)) continue;
      if (spec) out.push({ label: spec.label, value: spec.show(v) });
    }
    const watts = sim.power(part.id);
    if (watts !== null && Math.abs(watts) > NO_WATTS)
      out.push({ label: 'Heat', value: formatSI(Math.abs(watts), 'W') });
    return out;
  });

  let holding = $state(false);
  function hold(down: boolean): void {
    holding = down;
    sim.press(part.id, down);
  }
</script>

{#if sim.powered && part.type !== 'meter' && part.type !== 'scope'}
  <section class="live" aria-label="Live readings">
    <h3>Live <span class="dot" class:on={sim.running}></span></h3>
    {#if rows.length}
      <dl>
        {#each rows as r (r.label)}
          <dt>{r.label}</dt>
          <dd class="mono">
            {r.value}{#if r.hint}<small> · {r.hint}</small>{/if}
          </dd>
        {/each}
      </dl>
    {:else}
      <p class="muted small">No readings: this part isn't part of the running circuit.</p>
    {/if}
    {#if part.type === 'button'}
      <button
        class="btn btn-sm"
        class:btn-primary={holding}
        onpointerdown={() => hold(true)}
        onpointerup={() => hold(false)}
        onpointerleave={() => holding && hold(false)}
        onkeydown={(e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && hold(true)}
        onkeyup={(e) => (e.key === ' ' || e.key === 'Enter') && hold(false)}
      >
        Hold to press
      </button>
    {/if}
  </section>
{/if}

<style>
  .live {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    background: var(--c0);
    border: 2px solid var(--ui-panel-hi);
  }
  h3 {
    margin: 0;
    font-size: 9px;
    color: var(--ui-ok);
    text-transform: uppercase;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .dot {
    width: 6px;
    height: 6px;
    background: var(--ui-text-dim);
  }
  .dot.on {
    background: var(--ui-ok);
  }
  dl {
    margin: 0;
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px 10px;
    font-size: 15px;
  }
  dt {
    color: var(--ui-text-dim);
  }
  dd {
    margin: 0;
    color: var(--ui-text);
    font-size: 17px;
  }
  dd small {
    color: var(--ui-text-dim);
    font-family: var(--font-body);
    font-size: 14px;
  }
  .small {
    font-size: 15px;
    margin: 0;
  }
</style>
