<script lang="ts">
  /** An oscilloscope shown big, below the bench: it stays there whatever is selected. */
  import type { PartInstance, Props as PartProps } from '../../engine';
  import { ChangeItems, clonePart } from '../state/commands';
  import { doc } from '../state/doc.svelte';
  import ScopePanel from './ScopePanel.svelte';

  interface Props {
    id: string;
    onclose: () => void;
  }
  let { id, onclose }: Props = $props();

  const part = $derived.by((): PartInstance | null => {
    void doc.version;
    return doc.circuit.parts.find((p) => p.id === id && p.type === 'scope') ?? null;
  });

  function set(props: PartProps, what: string): void {
    if (!part) return;
    const next = clonePart(part);
    Object.assign(next.props, props);
    doc.run(
      new ChangeItems(
        what,
        { parts: [part], wires: [], notes: [] },
        { parts: [next], wires: [], notes: [] },
        `prop:${part.id}:${Object.keys(props).join()}`,
      ),
    );
  }
</script>

{#if part}
  <div class="dock" role="region" aria-label="{doc.scene.labels.get(id) ?? 'Oscilloscope'}, big screen">
    <ScopePanel {part} onset={set} big onbig={onclose} />
  </div>
{/if}

<style>
  .dock {
    container-type: size;
    flex: 0 1 auto;
    height: min(max(52%, 220px), 420px);
    min-height: 0;
    padding: 8px;
    background: var(--ui-panel);
    border-top: 2px solid var(--c0);
    overflow: hidden;
  }
  @media (max-width: 600px) {
    .dock {
      height: 66%;
    }
  }
  /* A phone on its side has no room for more than this. */
  @media (max-height: 499.98px) {
    .dock {
      position: absolute;
      inset: 0;
      z-index: 6;
      height: auto;
      border-top: 0;
    }
  }
</style>
