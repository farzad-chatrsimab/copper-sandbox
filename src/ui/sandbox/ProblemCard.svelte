<script lang="ts">
  import type { FixAction } from '../../engine';
  import type { BenchController } from '../bench/controller.svelte';
  import Icon from '../components/Icon.svelte';
  import { keepUnits, timeText } from '../describe';
  import { canFix, type Problem } from '../problems';
  import { doc } from '../state/doc.svelte';

  interface Props {
    problem: Problem;
    controller: BenchController;
    /** Show on the bench what it is about (left out where you are already looking at it). */
    onshow?: (d: Problem) => void;
  }
  let { problem: d, controller: ctl, onshow }: Props = $props();

  const fixes = $derived.by((): FixAction[] => {
    void doc.version;
    return (d.actions ?? []).filter((a) => canFix(a, doc.circuit.parts));
  });
  const fused = $derived(!!d.broken && doc.scene.byId.get(d.broken)?.part.type === 'meter');
  const label = $derived(d.broken ? (doc.scene.labels.get(d.broken) ?? 'it') : '');

  /** Just used: a double click must not turn a part round and straight back again. */
  let busy = $state(false);

  function use(what: () => void): void {
    if (busy) return;
    busy = true;
    setTimeout(() => (busy = false), 800);
    what();
  }
</script>

{#snippet text()}
  <span class="title">
    <b>{d.title}</b>
    {#if d.time !== undefined}<small class="mono">at {timeText(d.time)}</small>{/if}
  </span>
  <span>{keepUnits(d.detail)}</span>
  {#if d.fix}<span class="fix">Try: {keepUnits(d.fix)}</span>{/if}
{/snippet}

<div class="card {d.severity}">
  {#if onshow}
    <button class="item" onclick={() => onshow(d)}>{@render text()}</button>
  {:else}
    <div class="item">{@render text()}</div>
  {/if}
  {#if fixes.length || d.broken}
    <div class="actions">
      {#each fixes as a (a.label)}
        <button class="btn btn-sm btn-primary" onclick={() => use(() => ctl.fix(a))}>
          <Icon name={a.kind === 'place' ? 'plus' : 'check'} size={16} />
          {a.label}
        </button>
      {/each}
      {#if d.broken}
        <button class="btn btn-sm" onclick={() => use(() => ctl.replace([d.broken!]))}>
          <Icon name="reset" size={16} />
          {fused ? 'Replace its fuse' : `Replace ${label}`}
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .card {
    border-left: 4px solid var(--ui-warn);
    background: var(--c0);
  }
  .card.error {
    border-left-color: var(--ui-danger);
  }
  .card.info {
    border-left-color: var(--ui-text-dim);
  }
  .item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    padding: 6px 8px;
    background: none;
    border: 0;
    color: var(--ui-text-dim);
    font-family: var(--font-body);
    font-size: 15px;
    text-align: left;
  }
  button.item {
    cursor: pointer;
  }
  button.item:hover,
  button.item:focus-visible {
    background: var(--ui-panel-hi);
  }
  .title {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0 12px;
  }
  .title b {
    font-weight: 400;
    font-size: 16px;
    color: var(--ui-text);
  }
  .title small {
    font-size: 14px;
  }
  .fix {
    color: var(--ui-accent);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 2px 8px 8px;
  }
  /* "Change R1 to 390 Ω and replace LED1" takes two lines in the inspector. */
  .actions .btn {
    padding-block: 4px;
    text-align: left;
    line-height: 1.15;
  }
</style>
