<script lang="ts">
  /** An oscilloscope up close: its screen, its knobs, and what it measures. */
  import { sfx } from '../../audio/sfx';
  import { formatSI, signalOf, type PartInstance, type Props as PartProps } from '../../engine';
  import { SCOPE } from '../../engine/parts/models';
  import { voltsText } from '../bench/readings';
  import Icon from '../components/Icon.svelte';
  import { sim } from '../state/sim.svelte';
  import ScopeScreen from './ScopeScreen.svelte';
  import Stepper from './Stepper.svelte';

  interface Props {
    part: PartInstance;
    /** Change some of its settings. */
    onset: (props: PartProps, what: string) => void;
    /** Show it big, below the bench (or put it away again). */
    onbig?: () => void;
    big?: boolean;
  }
  let { part, onset, onbig, big = false }: Props = $props();

  const value = (key: string, d: number) => Number(part.props[key] ?? d);
  const time = $derived(value('time', 0.1));

  function step(key: string, steps: readonly number[], now: number, by: 1 | -1, what: string): void {
    const next = steps[steps.indexOf(now) + by];
    if (next === undefined) return;
    onset({ [key]: next }, what);
    sfx.play('tick');
  }

  const rows = $derived(
    ([1, 2] as const).map((n) => {
      const joined = !!sim.live && sim.joined(part.id, n - 1);
      const s = joined ? signalOf(sim.readouts(part.id), n) : null;
      return {
        n,
        joined,
        volts: value(`volts${n}`, 2),
        zero: value(`zero${n}`, n === 1 ? -2 : -3),
        short: s
          ? `${voltsText(s.hi - s.lo)} from bottom to top${s.hz ? `, ${formatSI(s.hz, 'Hz')}` : ''}`
          : '',
        facts: s
          ? [
              ['Bottom to top', voltsText(s.hi - s.lo)],
              ['On average', voltsText(Math.abs(s.mean) < (s.hi - s.lo) / 2000 ? 0 : s.mean)],
              ['Strength (RMS)', voltsText(s.rms)],
              ['Comes round', s.hz ? `${formatSI(1 / s.hz, 's')} (${formatSI(s.hz, 'Hz')})` : 'not yet'],
            ]
          : [],
      };
    }),
  );

  function auto(): void {
    const props = sim.autoset(part.id);
    if (!props) return;
    onset(props, 'Set up the oscilloscope');
    sfx.play('click');
  }
</script>

<section class="scope" class:big aria-label="Oscilloscope screen">
  <ScopeScreen {part} fit={big} />
  <div class="controls">
    <div class="buttons">
      <button
        class="btn btn-sm btn-primary"
        disabled={!sim.live || !rows.some((r) => r.joined)}
        title="Find settings that show what comes in"
        onclick={auto}
      >
        <Icon name="wave" size={16} /> Auto
      </button>
      {#if onbig}
        <button class="btn btn-sm" aria-pressed={big} onclick={onbig}>
          <Icon name={big ? 'close' : 'zoomIn'} size={16} />
          {big ? 'Put away' : 'Big screen'}
        </button>
      {/if}
    </div>
    <Stepper
      label="Time per square"
      value={formatSI(time, 's')}
      atStart={time === SCOPE.times[0]}
      atEnd={time === SCOPE.times.at(-1)}
      onstep={(by) => step('time', SCOPE.times, time, by, 'Change time per square')}
    />
    {#each rows as r (r.n)}
      <div class="channel ch{r.n}">
        <h4>
          Channel {r.n}{#if sim.powered && !r.joined}<small> · nothing connected</small>{/if}
        </h4>
        <Stepper
          label="Volts per square"
          value={formatSI(r.volts, 'V')}
          atStart={r.volts === SCOPE.volts[0]}
          atEnd={r.volts === SCOPE.volts.at(-1)}
          onstep={(by) => step(`volts${r.n}`, SCOPE.volts, r.volts, by, 'Change volts per square')}
        />
        <Stepper
          label="0 V line"
          value={r.zero > 0 ? `+${r.zero}` : String(r.zero).replace('-', '−')}
          atStart={r.zero <= -4}
          atEnd={r.zero >= 4}
          onstep={(by) =>
            onset(
              { [`zero${r.n}`]: Math.min(4, Math.max(-4, Math.round((r.zero + by * 0.5) * 2) / 2)) },
              'Move the 0 V line',
            )}
        />
        {#if big && r.facts.length}
          <p class="facts mono">{r.short}</p>
        {:else if r.facts.length}
          <dl>
            {#each r.facts as [name, text] (name)}
              <dt>{name}</dt>
              <dd class="mono">{text}</dd>
            {/each}
          </dl>
        {/if}
      </div>
    {/each}
  </div>
</section>

<style>
  .scope {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .controls {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .buttons {
    display: flex;
    gap: 6px;
  }
  .channel {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px 8px;
    border-left: 4px solid var(--sig-ch-1);
    background: var(--c0);
  }
  .channel.ch2 {
    border-left-color: var(--sig-ch-2);
  }
  h4 {
    margin: 0;
    font-family: var(--font-body);
    font-size: 17px;
    color: var(--sig-ch-1);
  }
  .ch2 h4 {
    color: var(--sig-ch-2);
  }
  h4 small {
    color: var(--ui-text-dim);
    font-size: 14px;
  }
  dl {
    margin: 0;
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0 12px;
    font-size: 15px;
  }
  dt {
    color: var(--ui-text-dim);
  }
  dd {
    margin: 0;
    font-size: 16px;
    white-space: nowrap;
  }
  .facts {
    margin: 0;
    font-size: 16px;
  }
  .big {
    flex-direction: row;
    height: 100%;
  }
  .big :global(.screen) {
    flex: 1;
    min-width: 0;
    min-height: 0;
  }
  .big .controls {
    flex: none;
    width: min(290px, 48cqw);
    overflow-y: auto;
  }
  /* Upright: the knobs go below the screen. */
  @container (max-width: 560px) and (min-height: 240px) {
    .big {
      flex-direction: column;
    }
    .big :global(.screen) {
      flex: 3;
    }
    .big .controls {
      flex: 2;
      width: auto;
      min-height: 0;
    }
  }
</style>
