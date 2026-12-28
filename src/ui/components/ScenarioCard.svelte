<script lang="ts">
  /** A ready-made circuit in a list: its picture, its name and what it is about. */
  import { sfx } from '../../audio/sfx';
  import { tidy } from '../../content/rich';
  import type { Scenario } from '../../content/scenarios';
  import { href } from '../route';
  import CircuitPicture from './CircuitPicture.svelte';

  interface Props {
    scenario: Scenario;
  }
  let { scenario: s }: Props = $props();
</script>

<a
  class="card"
  href={href('sandbox', [], { scenario: s.id })}
  onmouseenter={() => sfx.play('hover')}
  onclick={() => sfx.play('select')}
>
  <CircuitPicture circuit={s.circuit} moment={s.moment} />
  <span class="text">
    <span class="name">{s.title}</span>
    <span class="blurb">{tidy(s.blurb)}</span>
  </span>
</a>

<style>
  .card {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    text-decoration: none;
    color: var(--ui-text);
    background: var(--ui-panel);
    border: 2px solid var(--ui-panel-hi);
    box-shadow: 4px 4px 0 0 var(--c0);
  }
  .card:hover,
  .card:focus-visible {
    background: var(--ui-panel-hi);
    border-color: var(--ui-accent);
    transform: translate(-2px, -2px);
    box-shadow: 6px 6px 0 0 var(--c0);
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 10px 12px 12px;
  }
  .name {
    font-size: 19px;
    line-height: 1.15;
  }
  .blurb {
    color: var(--ui-text-dim);
    font-size: 16px;
    line-height: 1.3;
  }
</style>
