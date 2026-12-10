<script lang="ts">
  import type { Diagnostic } from '../../engine';
  import Icon from '../components/Icon.svelte';
  import { doc } from '../state/doc.svelte';
  import { sim } from '../state/sim.svelte';

  interface Props {
    /** Select and show the parts a problem is about. */
    onfocus: (parts: string[], wires: string[]) => void;
  }
  let { onfocus }: Props = $props();

  let open = $state(false);

  /** Errors first, then warnings, then gentle notes ("R2 isn't connected yet"). */
  const RANK = { error: 0, warning: 1, info: 2 } as const;
  const list = $derived(
    [...sim.damage, ...sim.runtime, ...doc.diagnostics].sort((a, b) => RANK[a.severity] - RANK[b.severity]),
  );
  const errors = $derived(list.filter((d) => d.severity === 'error').length);
  const warnings = $derived(list.filter((d) => d.severity === 'warning').length);
  const notes = $derived(list.length - errors - warnings);
  const empty = $derived(doc.circuit.parts.length === 0);

  function show(d: Diagnostic): void {
    onfocus(d.parts ?? [], d.wires ?? []);
  }
</script>

<section class="problems" class:open aria-label="Problems">
  <button class="bar" aria-expanded={open} onclick={() => (open = !open)} disabled={!list.length}>
    {#if errors + warnings}
      <span class="icon" class:error={errors > 0}><Icon name="warning" size={16} /></span>
      <span>
        {errors + warnings} thing{errors + warnings === 1 ? '' : 's'} to check{errors
          ? ` (${errors} serious)`
          : ''}{notes ? ` · ${notes} note${notes === 1 ? '' : 's'}` : ''}
      </span>
      <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} />
    {:else if notes}
      <span class="icon info"><Icon name="info" size={16} /></span>
      <span>Nothing wrong so far · {notes} note{notes === 1 ? '' : 's'}</span>
      <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} />
    {:else if empty}
      <span class="muted">Checks appear here once there is a circuit.</span>
    {:else}
      <span class="icon ok"><Icon name="check" size={16} /></span>
      <span class="muted">The wiring looks complete.</span>
    {/if}
  </button>
  {#if open && list.length}
    <ul class="scroll">
      {#each list as d, i (i)}
        <li class={d.severity}>
          <button class="item" onclick={() => show(d)}>
            <b>{d.title}</b>
            <span>{d.detail}</span>
            {#if d.fix}<span class="fix">Try: {d.fix}</span>{/if}
          </button>
        </li>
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
    height: 30px;
    padding: 0 10px;
    background: none;
    border: 0;
    color: var(--ui-text);
    font-family: var(--font-body);
    font-size: 16px;
    cursor: pointer;
    text-align: left;
  }
  .bar[disabled] {
    cursor: default;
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
  ul {
    list-style: none;
    margin: 0;
    padding: 0 8px 8px;
    max-height: 30vh;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  li {
    border-left: 4px solid var(--ui-warn);
  }
  li.error {
    border-left-color: var(--ui-danger);
  }
  li.info {
    border-left-color: var(--ui-text-dim);
  }
  .item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    padding: 6px 8px;
    background: var(--c0);
    border: 0;
    color: var(--ui-text);
    font-family: var(--font-body);
    font-size: 15px;
    text-align: left;
    cursor: pointer;
  }
  .item:hover,
  .item:focus-visible {
    background: var(--ui-panel-hi);
  }
  .item b {
    font-weight: 400;
    color: var(--ui-text);
    font-size: 16px;
  }
  .item span {
    color: var(--ui-text-dim);
  }
  .fix {
    color: var(--ui-accent) !important;
  }
</style>
