<script lang="ts">
  import { formatSI, SPEEDS } from '../../engine';
  import Icon from '../components/Icon.svelte';
  import { doc } from '../state/doc.svelte';
  import { sim } from '../state/sim.svelte';

  const hasParts = $derived(doc.circuit.parts.some((p) => p.type !== 'breadboard'));
  const tl = $derived(sim.timeline);
  const pos = $derived(tl.index < 0 ? Math.max(0, tl.count - 1) : tl.index);
  const rewound = $derived(sim.powered && tl.index >= 0);

  const speedName = (s: number) =>
    s >= 1 ? `${s}×` : s >= 0.1 ? `${s}× slow` : `1/${Math.round(1 / s).toLocaleString()} slow`;

  function fmtTime(t: number): string {
    if (t < 60) return formatSI(t, 's', 3);
    const m = Math.floor(t / 60);
    return `${m} min ${(t - m * 60).toFixed(1)} s`;
  }

  const state = $derived.by(() => {
    if (!sim.powered) return 'Off';
    if (rewound) return 'Rewound';
    if (!sim.running) return 'Paused';
    if (sim.actualSpeed > 0 && sim.actualSpeed < sim.speed * 0.8) return 'Running (can’t keep up)';
    return 'Running';
  });

  function timeAt(i: number): string {
    if (tl.count < 2) return fmtTime(tl.end);
    return fmtTime(tl.start + ((tl.end - tl.start) * i) / (tl.count - 1));
  }
</script>

<div class="runbar" role="toolbar" aria-label="Power and time">
  <button
    class="btn btn-sm power"
    class:on={sim.powered}
    aria-pressed={sim.powered}
    disabled={!hasParts && !sim.powered}
    onclick={() => sim.togglePower()}
    title={sim.powered ? 'Switch the bench off (P)' : 'Switch the bench on: let the current flow (P)'}
  >
    <Icon name="power" size={16} />
    <span>{sim.powered ? 'Power off' : 'Power on'}</span>
  </button>

  <div class="group">
    <button
      class="btn btn-sm btn-ghost btn-icon"
      disabled={!sim.powered}
      onclick={() => sim.toggleRun()}
      aria-label={sim.running ? 'Pause' : 'Carry on'}
      title={sim.running ? 'Pause time (K)' : 'Carry on (K)'}
    >
      <Icon name={sim.running ? 'pause' : 'play'} size={16} />
    </button>
    <button
      class="btn btn-sm btn-ghost btn-icon"
      disabled={!hasParts}
      onclick={() => sim.step()}
      aria-label="Step"
      title="Step: let a moment pass, then pause (.)"
    >
      <Icon name="step" size={16} />
    </button>
    <button
      class="btn btn-sm btn-ghost btn-icon"
      disabled={!sim.powered || tl.count < 2}
      onclick={() => sim.stepBack()}
      aria-label="Step back"
      title="Step back in time (,)"
    >
      <Icon name="rewind" size={16} />
    </button>
    <button
      class="btn btn-sm btn-ghost btn-icon"
      disabled={!sim.powered}
      onclick={() => sim.restart()}
      aria-label="Switch off and on again"
      title="Switch off and on again: capacitors empty, motors stop, time starts at zero"
    >
      <Icon name="reset" size={16} />
    </button>
  </div>

  <label
    class="speed"
    title="Slow motion makes fast things watchable: at 1/1,000 a millisecond takes a second"
  >
    <Icon name="clock" size={16} />
    <span class="sr-only">Speed</span>
    <select
      value={String(sim.speed)}
      onchange={(e) => sim.setSpeed(Number((e.currentTarget as HTMLSelectElement).value))}
    >
      {#each SPEEDS as s (s)}
        <option value={String(s)}>{speedName(s)}</option>
      {/each}
    </select>
  </label>

  <span
    class="time mono"
    aria-live="off"
    title="Time since the bench was switched on, in the circuit's own time"
  >
    {sim.powered ? fmtTime(sim.time) : '–'}
  </span>
  <span class="state" class:live={sim.powered && sim.running && !rewound} class:warn={rewound}>{state}</span>

  {#if sim.powered && tl.count > 1}
    <label class="timeline" title="Rewind: drag back through the last minute of the circuit's life">
      <span class="sr-only">Timeline</span>
      <input
        type="range"
        min="0"
        max={Math.max(0, tl.count - 1)}
        step="1"
        value={pos}
        oninput={(e) => sim.seek(Number((e.currentTarget as HTMLInputElement).value))}
        aria-valuetext={timeAt(pos)}
      />
    </label>
    {#if rewound}
      <button class="btn btn-sm" onclick={() => sim.backToNow()} title="Back to the newest moment">
        Now
      </button>
    {/if}
  {/if}
</div>

<style>
  .runbar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 8px;
    background: var(--ui-panel);
    border-bottom: 2px solid var(--c0);
    min-height: 38px;
    flex-wrap: wrap;
  }
  .power {
    gap: 6px;
  }
  .power.on {
    --btn-bg: var(--ui-ok);
    color: var(--c0);
  }
  .group {
    display: flex;
    gap: 2px;
  }
  .speed {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--ui-text-dim);
  }
  .speed select {
    font-size: 16px;
    padding: 2px 4px;
  }
  .time {
    min-width: 70px;
    font-size: 18px;
    color: var(--ui-text);
  }
  .state {
    font-size: 15px;
    color: var(--ui-text-dim);
  }
  .state.live {
    color: var(--ui-ok);
  }
  .state.warn {
    color: var(--ui-warn);
  }
  .timeline {
    flex: 1;
    min-width: 120px;
    display: flex;
  }
  .timeline input {
    width: 100%;
  }
</style>
