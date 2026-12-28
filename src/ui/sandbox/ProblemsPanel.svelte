<script lang="ts">
  import { tick } from 'svelte';
  import type { BenchController } from '../bench/controller.svelte';
  import Icon from '../components/Icon.svelte';
  import type { Problem } from '../problems';
  import { doc } from '../state/doc.svelte';
  import { problems } from '../state/problems.svelte';
  import ProblemCard from './ProblemCard.svelte';

  interface Props {
    controller: BenchController;
    /** Select and show the parts a problem is about. */
    onfocus: (parts: string[], wires: string[]) => void;
  }
  let { controller: ctl, onfocus }: Props = $props();

  let cards: HTMLUListElement | undefined = $state();

  const list = $derived(problems.list);
  const errors = $derived(list.filter((d) => d.severity === 'error').length);
  const warnings = $derived(list.filter((d) => d.severity === 'warning').length);
  const notes = $derived(list.length - errors - warnings);
  const empty = $derived(doc.circuit.parts.length === 0);
  const broken = $derived(problems.brokenParts);

  function show(d: Problem): void {
    onfocus(d.parts ?? [], d.wires ?? []);
  }

  // Somebody asked why a part broke: go to what it says about it.
  $effect(() => {
    const asked = problems.asked;
    if (!asked) return;
    problems.asked = null;
    void tick().then(() => {
      const card = cards?.children[list.findIndex((d) => d.parts?.includes(asked.part))];
      card?.scrollIntoView({ block: 'nearest' });
      card?.querySelector('button')?.focus({ preventScroll: true });
    });
  });
</script>

<section class="problems" aria-label="Problems">
  <button class="bar" aria-expanded={problems.open} onclick={() => problems.toggle()} disabled={!list.length}>
    {#if errors + warnings}
      <span class="icon" class:error={errors > 0}><Icon name="warning" size={16} /></span>
      <span>
        {errors + warnings} thing{errors + warnings === 1 ? '' : 's'} to check{errors
          ? ` (${errors} serious)`
          : ''}{notes ? ` · ${notes} note${notes === 1 ? '' : 's'}` : ''}
      </span>
      {#if !problems.open}<span class="first muted">{list[0]!.title}</span>{/if}
      <Icon name={problems.open ? 'chevronDown' : 'chevronRight'} size={16} />
    {:else if notes}
      <span class="icon info"><Icon name="info" size={16} /></span>
      <span>Nothing wrong so far · {notes} note{notes === 1 ? '' : 's'}</span>
      <Icon name={problems.open ? 'chevronDown' : 'chevronRight'} size={16} />
    {:else if empty}
      <span class="muted">Checks appear here once there is a circuit.</span>
    {:else}
      <span class="icon ok"><Icon name="check" size={16} /></span>
      <span class="muted">The wiring looks complete.</span>
    {/if}
  </button>
  <p class="sr-only" aria-live="polite">{problems.news}</p>
  {#if problems.open && list.length}
    {#if broken.length > 1}
      <div class="all">
        <span class="muted">{broken.length} parts are broken.</span>
        <button class="btn btn-sm" onclick={() => ctl.replace(broken)}>
          <Icon name="reset" size={16} /> Replace them all
        </button>
      </div>
    {/if}
    <ul class="scroll" bind:this={cards}>
      {#each list as d (d.key)}
        <li><ProblemCard problem={d} controller={ctl} onshow={show} /></li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .problems {
    background: var(--ui-panel);
    border-top: 2px solid var(--c0);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 32px;
    /* (There may be something beside it.) */
    padding: 0 var(--bar-right, 10px) 0 10px;
    background: none;
    border: 0;
    color: var(--ui-text);
    font-family: var(--font-body);
    font-size: 16px;
    cursor: pointer;
    text-align: left;
    white-space: nowrap;
  }
  .bar[disabled] {
    cursor: default;
  }
  .first {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .icon {
    display: grid;
    color: var(--ui-warn);
  }
  .icon.error {
    color: var(--ui-danger);
  }
  .icon.ok {
    color: var(--ui-ok);
  }
  .icon.info {
    color: var(--ui-text-dim);
  }
  .all {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 8px 6px;
    font-size: 15px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0 8px 8px;
    max-height: 30vh;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
</style>
