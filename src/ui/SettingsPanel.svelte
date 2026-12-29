<script lang="ts">
  import { sfx } from '../audio/sfx';
  import { CHALLENGES } from '../content/challenges';
  import { THEMES, THEME_IDS } from '../styles/palette';
  import { progress } from './state/progress.svelte';
  import type { Progress } from './state/progress-data';
  import { settings } from './state/settings.svelte';
  import { discovered } from './state/story.svelte';

  /** What was just forgotten, for as long as this page is open. */
  let old = $state.raw<Partial<Record<keyof Progress, Progress>>>({});

  const known = $derived([
    { what: 'found', count: discovered().length, one: 'discovery', many: 'discoveries' },
    {
      what: 'solved',
      count: CHALLENGES.filter((c) => c.id in progress.data.solved).length,
      one: 'solved challenge',
      many: 'solved challenges',
    },
  ] as const);

  function forget(what: keyof Progress): void {
    old = { ...old, [what]: progress.forget(what) };
    sfx.play('click');
  }

  function remember(what: keyof Progress): void {
    const { [what]: before, ...rest } = old;
    if (before) progress.remember(before);
    old = rest;
    sfx.play('click');
  }

  function seg<T extends string>(key: 'motion' | 'flow' | 'resistors', value: T): void {
    (settings.data as unknown as Record<string, unknown>)[key] = value;
    sfx.play('click');
  }
</script>

<div class="settings">
  <fieldset>
    <legend>Sound</legend>
    <label class="row">
      <input type="checkbox" bind:checked={settings.data.sound} onchange={() => sfx.unlock()} />
      <span>Chiptune sound effects</span>
    </label>
    <label class="row">
      <span class="label">Volume</span>
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        bind:value={settings.data.volume}
        disabled={!settings.data.sound}
        onchange={() => sfx.play('click')}
        aria-label="Volume"
      />
      <span class="mono">{Math.round(settings.data.volume * 100)}%</span>
    </label>
  </fieldset>

  <fieldset>
    <legend>Screen</legend>
    <label class="row">
      <input type="checkbox" bind:checked={settings.data.crt} />
      <span>CRT effect (scanlines and glow)</span>
    </label>
    <label class="row">
      <input type="checkbox" bind:checked={settings.data.showBoot} />
      <span>Show the bench self-test at start-up</span>
    </label>
    <div class="row" role="radiogroup" aria-label="Motion">
      <span class="label">Motion</span>
      {#each [['system', 'Follow system'], ['reduce', 'Reduced'], ['full', 'Full']] as [v, l] (v)}
        <button
          class="btn btn-sm"
          role="radio"
          aria-checked={settings.data.motion === v}
          onclick={() => seg('motion', v)}
        >
          {l}
        </button>
      {/each}
    </div>
  </fieldset>

  <fieldset>
    <legend>Current and voltage</legend>
    <label class="row">
      <input type="checkbox" bind:checked={settings.data.currentDots} />
      <span>Animate current as moving dots</span>
    </label>
    <div class="row" role="radiogroup" aria-label="Current direction">
      <span class="label">Dots show</span>
      {#each [['conventional', 'Conventional current (+ to −)'], ['electron', 'Electron flow (− to +)']] as [v, l] (v)}
        <button
          class="btn btn-sm"
          role="radio"
          aria-checked={settings.data.flow === v}
          onclick={() => seg('flow', v)}
        >
          {l}
        </button>
      {/each}
    </div>
    <label class="row">
      <input type="checkbox" bind:checked={settings.data.voltageColors} />
      <span>Colour wires by their voltage</span>
    </label>
    <label class="row">
      <input type="checkbox" bind:checked={settings.data.minimap} />
      <span>Show minimap</span>
    </label>
    <label class="row">
      <input type="checkbox" bind:checked={settings.data.labels} />
      <span>Show part labels (R1, LED1) on the bench</span>
    </label>
    <div class="row" role="radiogroup" aria-label="Resistors in the schematic">
      <span class="label">Resistors</span>
      {#each [['box', 'Boxes in the schematic'], ['zigzag', 'Zigzags (as in the US)']] as [v, l] (v)}
        <button
          class="btn btn-sm"
          role="radio"
          aria-checked={settings.data.resistors === v}
          onclick={() => seg('resistors', v)}
        >
          {l}
        </button>
      {/each}
    </div>
  </fieldset>

  <fieldset>
    <legend>Learning</legend>
    <label class="row">
      <input type="checkbox" bind:checked={settings.data.narration} />
      <span>What's happening? Say it in words while the power is on</span>
    </label>
    <label class="row">
      <input type="checkbox" bind:checked={settings.data.discoveries} />
      <span>Tell me when I discover something</span>
    </label>
    {#each known as k (k.what)}
      {#if old[k.what]}
        <div class="row">
          <span class="muted">All {k.many} are forgotten.</span>
          <button class="btn btn-sm" onclick={() => remember(k.what)}>Bring them back</button>
        </div>
      {:else if k.count}
        <div class="row">
          <span>{k.count} {k.count === 1 ? k.one : k.many} so far</span>
          <button class="btn btn-sm" onclick={() => forget(k.what)}>
            Forget {k.count === 1 ? 'it' : 'them'}, and start again
          </button>
        </div>
      {/if}
    {/each}
  </fieldset>

  <fieldset>
    <legend>Palette</legend>
    <div class="themes" role="radiogroup" aria-label="Palette theme">
      {#each THEME_IDS as id (id)}
        {@const t = THEMES[id]}
        <button
          class="theme"
          role="radio"
          aria-checked={settings.data.theme === id}
          class:active={settings.data.theme === id}
          onclick={() => {
            settings.data.theme = id;
            sfx.play('select');
          }}
        >
          <span class="swatches" aria-hidden="true">
            {#each t.colors as c, i (i)}<span style="background:{c}"></span>{/each}
          </span>
          <span class="tname">{t.name}</span>
          <span class="tdesc muted">{t.description}</span>
        </button>
      {/each}
    </div>
  </fieldset>

  <div class="row end">
    <button class="btn" onclick={() => settings.reset()}>Reset to defaults</button>
  </div>
</div>

<style>
  .settings {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  fieldset {
    border: 2px solid var(--ui-panel-hi);
    padding: 12px 14px 14px;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  legend {
    font-family: var(--font-head);
    font-size: 10px;
    color: var(--ui-accent);
    padding: 0 6px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  label.row {
    flex-wrap: nowrap;
  }
  .row.end {
    justify-content: flex-end;
  }
  .label {
    min-width: 120px;
  }
  .themes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 10px;
  }
  .theme {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    padding: 10px;
    background: var(--c0);
    border: 2px solid var(--ui-panel-hi);
    color: var(--ui-text);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .theme.active {
    border-color: var(--ui-accent);
  }
  .swatches {
    display: grid;
    grid-template-columns: repeat(16, 10px);
    gap: 0;
  }
  .swatches span {
    width: 10px;
    height: 14px;
  }
  .tname {
    font-family: var(--font-head);
    font-size: 10px;
  }
  .tdesc {
    font-size: 15px;
  }
</style>
