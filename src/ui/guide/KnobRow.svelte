<script lang="ts">
  /** Something to turn, flip or press below a moving picture. */
  import { sfx } from '../../audio/sfx';
  import type { Knob } from '../../content/guide';
  import { dialText, nearest, stops } from './dials';

  interface Props {
    knob: Knob;
    value: number | boolean | string;
    onturn: (to: number | boolean | string) => void;
  }
  let { knob, value, onturn }: Props = $props();

  const all = $derived(knob.kind === 'dial' ? stops(knob) : []);

  function hold(down: boolean): void {
    if (value === down) return;
    if (down) sfx.play('click');
    onturn(down);
  }
</script>

{#if knob.kind === 'dial'}
  {@const text = dialText(Number(value), knob.unit)}
  <label class="knob">
    <span class="what">{knob.label}</span>
    <input
      type="range"
      min="0"
      max={all.length - 1}
      value={nearest(all, Number(value))}
      aria-valuetext={text}
      oninput={(e) => onturn(all[Number(e.currentTarget.value)]!)}
    />
    <output class="mono">{text}</output>
  </label>
{:else if knob.kind === 'switch'}
  <label class="knob flip">
    <input
      type="checkbox"
      checked={value === true}
      onchange={(e) => {
        sfx.play('click');
        onturn(e.currentTarget.checked);
      }}
    />
    <span>{knob.label}</span>
  </label>
{:else if knob.kind === 'choice'}
  <label class="knob">
    <span class="what">{knob.label}</span>
    <select value={String(value)} onchange={(e) => onturn(e.currentTarget.value)}>
      {#each knob.choices as [v, name] (v)}
        <option value={v}>{name}</option>
      {/each}
    </select>
  </label>
{:else}
  <button
    class="btn hold"
    aria-pressed={value === true}
    onpointerdown={(e) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      hold(true);
    }}
    onpointerup={() => hold(false)}
    onpointercancel={() => hold(false)}
    onkeydown={(e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      hold(true);
    }}
    onkeyup={(e) => {
      if (e.key === ' ' || e.key === 'Enter') hold(false);
    }}
    onblur={() => hold(false)}
    oncontextmenu={(e) => e.preventDefault()}
  >
    {knob.label}
  </button>
{/if}

<style>
  .knob {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 12px;
    font-size: 17px;
  }
  .what {
    flex: 0 1 200px;
    color: var(--ui-text-dim);
    line-height: 1.15;
  }
  input[type='range'] {
    flex: 1 1 160px;
    min-width: 0;
    height: 26px;
  }
  output {
    flex: none;
    min-width: 76px;
    text-align: right;
    color: var(--ui-accent);
  }
  select {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
  }
  .flip {
    align-self: flex-start;
    cursor: pointer;
  }
  .hold {
    align-self: flex-start;
    touch-action: none;
  }
</style>
