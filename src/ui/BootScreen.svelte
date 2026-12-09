<script lang="ts">
  /**
   * A short, skippable bench self-test. Purely for fun: it introduces the vocabulary
   * (supply, breadboard strips, parts, meter, scope, solver) before the bench opens.
   */
  import { onMount } from 'svelte';
  import { sfx } from '../audio/sfx';
  import { settings } from './state/settings.svelte';

  interface Props {
    onDone: () => void;
  }
  let { onDone }: Props = $props();

  type Line = { label: string; status?: string; tone?: 'ok' | 'info' | 'head' };

  /** Breadboard strips checked by the animated continuity test. */
  const STRIPS = 64;

  const SCRIPT: Line[] = [
    { label: 'COPPER SANDBOX BENCH v1.0', tone: 'head' },
    { label: 'Copyright (C) 2026 Copper Sandbox contributors - MIT License' },
    { label: '' },
    { label: 'SUPPLY ..... 0-30 V / 0-3 A, current limit armed', status: 'OK' },
    { label: 'CONTINUITY   ', status: 'STRIPS' },
    { label: 'PARTS BIN .. R C L D LED Q FET RELAY FUSE MOTOR', status: 'STOCKED' },
    { label: 'METER ...... V A Ω continuity diode', status: 'CALIBRATED' },
    { label: 'SCOPE ...... 2 channels, auto trigger', status: 'OK' },
    { label: 'SOLVER ..... nodal analysis, Newton-Raphson', status: 'CONVERGED' },
    { label: 'SMOKE ...... none detected', status: 'OK' },
    { label: '' },
    { label: 'Warming up the soldering iron', tone: 'info' },
  ];

  let shown = $state(0);
  let strips = $state(0);
  let stripsDone = $state(false);
  let finished = false;

  function finish(): void {
    if (finished) return;
    finished = true;
    onDone();
  }

  function skip(): void {
    sfx.unlock();
    sfx.play('boot');
    finish();
  }

  onMount(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));

    if (settings.reducedMotion) {
      shown = SCRIPT.length;
      strips = STRIPS;
      stripsDone = true;
      later(900, finish);
    } else {
      let t = 120;
      SCRIPT.forEach((line, i) => {
        later(t, () => (shown = i + 1));
        if (line.status === 'STRIPS') {
          for (let n = 2; n <= STRIPS; n += 2) later(t + n * 9, () => (strips = n));
          t += STRIPS * 9 + 120;
          later(t - 60, () => (stripsDone = true));
        } else {
          t += line.label === '' ? 90 : 210;
        }
      });
      later(t + 650, finish);
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') return;
      e.preventDefault();
      skip();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('keydown', onKey);
    };
  });
</script>

<section class="boot" aria-label="Boot screen" onclick={skip} role="presentation">
  <div class="screen mono">
    {#each SCRIPT.slice(0, shown) as line, i (i)}
      <div class="line {line.tone ?? ''}">
        <span>{line.label}</span>
        {#if line.status === 'STRIPS'}
          <span class="count">{String(strips).padStart(3, '0')}/{STRIPS} STRIPS</span>
          {#if stripsDone}<span class="ok">OK</span>{/if}
        {:else if line.status}
          <span class="ok">{line.status}</span>
        {/if}
        {#if i === shown - 1 && line.tone === 'info'}<span class="cursor-blink"></span>{/if}
      </div>
    {/each}
  </div>
  <button class="btn btn-ghost skip" onclick={skip}>Press any key to skip</button>
</section>

<style>
  .boot {
    position: fixed;
    inset: 0;
    background: var(--c0);
    color: var(--c4);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: clamp(16px, 4vw, 48px);
    cursor: pointer;
  }
  .screen {
    font-size: clamp(18px, 2.4vw, 28px);
    line-height: 1.25;
    max-width: 60ch;
  }
  .line {
    min-height: 1.25em;
    display: flex;
    gap: 1ch;
    flex-wrap: wrap;
  }
  .line.head {
    color: var(--ui-accent);
  }
  .line.info {
    color: var(--ui-text);
  }
  .ok {
    color: var(--ui-ok);
  }
  .count {
    color: var(--ui-text);
  }
  .skip {
    align-self: flex-start;
    color: var(--ui-text-dim);
    font-size: 16px;
  }
</style>
