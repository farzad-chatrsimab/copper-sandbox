<script lang="ts">
  /** A multimeter up close: its display, its dial, and what the number means. */
  import { sfx } from '../../audio/sfx';
  import { meterDisplay, type PartInstance, type Props as PartProps } from '../../engine';
  import { DIALS } from '../../engine/parts/models';
  import { onPaletteChange } from '../../styles/tokens';
  import { LCD, paintLcd } from '../bench/instruments';
  import { Painter } from '../bench/painter';
  import { meterSays } from '../describe';
  import { problems } from '../state/problems.svelte';
  import { sim } from '../state/sim.svelte';

  interface Props {
    part: PartInstance;
    onset: (props: PartProps, what: string) => void;
  }
  let { part, onset }: Props = $props();

  /** Screen pixels for each of its art pixels. */
  const SCALE = 6;

  let canvas: HTMLCanvasElement;
  let theme = $state(0);
  const dial = $derived(String(part.props.dial ?? 'vdc'));
  const readouts = $derived(sim.readouts(part.id));
  const display = $derived(readouts?.reading === undefined ? null : meterDisplay(dial, readouts));
  const says = $derived(
    meterSays(dial, sim.powered ? readouts : null, {
      blown: part.props.blown === true,
      live: problems.about(part.id).some((d) => d.code === 'meter-live'),
    }),
  );

  $effect(() => onPaletteChange(() => theme++));

  $effect(() => {
    void theme;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    paintLcd(new Painter(ctx), 0, 0, display);
  });

  function turn(key: string): void {
    if (key === dial) return;
    onset({ dial: key }, 'Turn the dial');
    sfx.play('tick');
  }

  function keys(e: KeyboardEvent): void {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const n = DIALS.length;
    const next = DIALS[(DIALS.findIndex((d) => d.key === dial) + by + n) % n]!;
    turn(next.key);
    const root = e.currentTarget as HTMLElement;
    root.querySelector<HTMLElement>(`[data-dial="${next.key}"]`)?.focus();
  }
</script>

<section class="meter" aria-label="Multimeter display">
  <div
    class="lcd"
    role="img"
    aria-label={display ? `Shows ${display.text} ${display.unit}` : 'Display is blank'}
  >
    <canvas bind:this={canvas} width={LCD.w * SCALE} height={LCD.h * SCALE}></canvas>
  </div>
  <p class="says">{says}</p>
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="dial" role="radiogroup" aria-label="Dial" onkeydown={keys}>
    {#each DIALS as d (d.key)}
      <button
        class="btn btn-sm"
        role="radio"
        data-dial={d.key}
        aria-checked={d.key === dial}
        tabindex={d.key === dial ? 0 : -1}
        onclick={() => turn(d.key)}
      >
        {d.name}
      </button>
    {/each}
  </div>
</section>

<style>
  .meter {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .lcd {
    align-self: center;
  }
  canvas {
    display: block;
    width: 240px;
    height: 144px;
    image-rendering: pixelated;
  }
  .says {
    margin: 0;
    font-size: 16px;
    min-height: 40px;
  }
  .dial {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
  }
  .dial .btn {
    justify-content: flex-start;
    text-align: left;
    font-size: 14px;
    line-height: 1.1;
    min-height: 34px;
  }
  .dial .btn[aria-checked='true'] {
    background: var(--ui-accent);
    color: var(--c0);
  }
</style>
