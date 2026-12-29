<script lang="ts" module>
  export type View = 'bench' | 'schematic' | 'charges';

  /** The ways to look at a circuit, in the order of their keys (1, 2, 3). */
  export const VIEWS: readonly { id: View; name: string; icon: IconName; title: string }[] = [
    { id: 'bench', name: 'Bench', icon: 'breadboard', title: 'The parts and wires as you put them down' },
    { id: 'schematic', name: 'Schematic', icon: 'schematic', title: 'The same circuit, drawn in symbols' },
    { id: 'charges', name: 'Charges', icon: 'charges', title: 'What the charges do: height is voltage' },
  ];
</script>

<script lang="ts">
  import type { IconName } from '../../assets/icons';
  import { sfx } from '../../audio/sfx';
  import Icon from '../components/Icon.svelte';
  import { settings } from '../state/settings.svelte';

  interface Props {
    view: View;
    onview: (view: View) => void;
  }
  let { view, onview }: Props = $props();
</script>

<div class="views" role="toolbar" aria-label="Ways to look at the circuit">
  {#each VIEWS as v, i (v.id)}
    <button
      class="btn btn-sm"
      class:on={view === v.id}
      aria-pressed={view === v.id}
      aria-label={v.name}
      title="{v.title} ({i + 1})"
      onclick={() => (sfx.play('select'), onview(v.id))}
    >
      <Icon name={v.icon} size={16} /> <span class="name">{v.name}</span>
    </button>
  {/each}
  {#if view !== 'bench'}
    <button
      class="btn btn-sm btn-icon"
      class:on={settings.data.sideBySide}
      aria-pressed={settings.data.sideBySide}
      aria-label="Keep the bench beside it"
      title="Keep the bench beside it: what you point at in one lights up in the other"
      onclick={() => {
        settings.data.sideBySide = !settings.data.sideBySide;
        sfx.play('click');
      }}
    >
      <Icon name="split" size={16} />
    </button>
  {/if}
</div>

<style>
  .views {
    position: absolute;
    top: 8px;
    left: 8px;
    z-index: 4;
    display: flex;
    gap: 2px;
    padding: 2px;
    background: var(--c0);
    box-shadow: 3px 3px 0 0 rgb(0 0 0 / 0.35);
  }
  .on {
    --btn-bg: var(--ui-accent);
    color: var(--c0);
  }
  @media (max-width: 600px), (max-height: 499.98px) {
    .name {
      display: none;
    }
  }
</style>
