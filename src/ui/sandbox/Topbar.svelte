<script lang="ts">
  import { sfx } from '../../audio/sfx';
  import type { BenchController } from '../bench/controller.svelte';
  import { WIRE_COLORS } from '../bench/sprites';
  import Icon from '../components/Icon.svelte';
  import { href } from '../route';
  import { doc } from '../state/doc.svelte';

  interface Props {
    controller: BenchController;
    /** What the zoom buttons work on. */
    view: { zoomLevel: number; zoom: (dir: 1 | -1) => void; fit: () => void };
    drawerOpen: boolean;
    inspectorOpen: boolean;
    ontoggledrawer: () => void;
    ontoggleinspector: () => void;
    onundo: () => void;
    onredo: () => void;
    onsave: () => void;
    ondialog: (which: 'circuits' | 'share') => void;
  }
  let {
    controller: ctl,
    view,
    drawerOpen,
    inspectorOpen,
    ontoggledrawer,
    ontoggleinspector,
    onundo,
    onredo,
    onsave,
    ondialog,
  }: Props = $props();

  const wireLabel = $derived(
    ctl.wireColor === 'auto' ? 'Auto' : (WIRE_COLORS.find((c) => c.slot === ctl.wireColor)?.name ?? 'Auto'),
  );

  function cycleWireColor(): void {
    const list: ('auto' | number)[] = ['auto', ...WIRE_COLORS.map((c) => c.slot)];
    const i = list.indexOf(ctl.wireColor);
    ctl.wireColor = list[(i + 1) % list.length]!;
    sfx.play('tick');
  }
</script>

<header class="topbar">
  <a
    class="btn btn-ghost btn-icon"
    href={href('menu')}
    aria-label="Back to the start menu"
    title="Start menu"
  >
    <Icon name="back" size={24} />
  </a>
  <button
    class="btn btn-ghost btn-icon"
    aria-label="Parts drawer"
    aria-pressed={drawerOpen}
    title="Parts drawer"
    onclick={ontoggledrawer}
  >
    <Icon name="package" size={24} />
  </button>
  <h1 class="name" title={doc.circuit.name}>{doc.circuit.name}</h1>

  <div class="group" role="group" aria-label="Edit">
    <button
      class="btn btn-ghost btn-icon"
      aria-label={doc.undoLabel ? `Undo ${doc.undoLabel}` : 'Undo'}
      title={doc.undoLabel ? `Undo: ${doc.undoLabel} (Ctrl+Z)` : 'Nothing to undo'}
      disabled={!doc.undoLabel}
      onclick={onundo}
    >
      <Icon name="undo" size={24} />
    </button>
    <button
      class="btn btn-ghost btn-icon"
      aria-label={doc.redoLabel ? `Redo ${doc.redoLabel}` : 'Redo'}
      title={doc.redoLabel ? `Redo: ${doc.redoLabel} (Ctrl+Y)` : 'Nothing to redo'}
      disabled={!doc.redoLabel}
      onclick={onredo}
    >
      <Icon name="redo" size={24} />
    </button>
    <button
      class="btn btn-ghost btn-icon"
      aria-label="Add a note"
      title="Add a note"
      onclick={() => ctl.addNoteAtCenter()}
    >
      <Icon name="note" size={24} />
    </button>
    <button
      class="btn btn-ghost wire"
      aria-label="Colour for new wires: {wireLabel}"
      title="Colour for new wires (Auto: red to +, blue to −)"
      onclick={cycleWireColor}
    >
      <Icon name="wire" size={24} />
      <span
        class="chip"
        class:auto={ctl.wireColor === 'auto'}
        style:background={ctl.wireColor === 'auto' ? undefined : `var(--c${ctl.wireColor})`}
      ></span>
    </button>
  </div>

  <div class="group zoom" role="group" aria-label="View">
    <button
      class="btn btn-ghost btn-icon"
      aria-label="Zoom out"
      title="Zoom out (−)"
      onclick={() => view.zoom(-1)}
    >
      <Icon name="zoomOut" size={24} />
    </button>
    <span class="level mono" aria-live="polite">{Math.round((view.zoomLevel / 24) * 100)}%</span>
    <button
      class="btn btn-ghost btn-icon"
      aria-label="Zoom in"
      title="Zoom in (+)"
      onclick={() => view.zoom(1)}
    >
      <Icon name="zoomIn" size={24} />
    </button>
    <button
      class="btn btn-ghost btn-icon"
      aria-label="Fit the circuit in view"
      title="Fit (0)"
      onclick={() => view.fit()}
    >
      <Icon name="fit" size={24} />
    </button>
  </div>

  <div class="group right" role="group" aria-label="Files">
    <button
      class="btn btn-ghost btn-icon"
      aria-label="My circuits"
      title="My circuits: open, save, import"
      onclick={() => ondialog('circuits')}
    >
      <Icon name="open" size={24} />
    </button>
    <button
      class="btn btn-ghost btn-icon save"
      aria-label="Save to My circuits"
      title="Save (Ctrl+S)"
      onclick={onsave}
    >
      <Icon name="save" size={24} />
    </button>
    <button class="btn btn-primary btn-sm share" aria-label="Share" onclick={() => ondialog('share')}>
      <Icon name="share" size={16} /> <span>Share</span>
    </button>
    <button
      class="btn btn-ghost btn-icon"
      aria-label="Inspector"
      aria-pressed={inspectorOpen}
      title="Inspector"
      onclick={ontoggleinspector}
    >
      <Icon name="layers" size={24} />
    </button>
  </div>
</header>

<style>
  .topbar {
    display: flex;
    align-items: center;
    gap: 4px;
    height: var(--topbar-h);
    padding: 0 6px;
    background: var(--ui-panel);
    border-bottom: 2px solid var(--c0);
    min-width: 0;
  }
  .name {
    margin: 0 8px 0 4px;
    font-size: 11px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    flex: 0 1 220px;
    color: var(--ui-accent);
  }
  .group {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 6px;
    border-left: 2px solid var(--c0);
  }
  .group.right {
    margin-left: auto;
    border-left: 0;
  }
  .level {
    min-width: 46px;
    text-align: center;
    font-size: 18px;
    color: var(--ui-text-dim);
  }
  .wire {
    gap: 4px;
    padding: 4px 6px;
  }
  .chip {
    width: 14px;
    height: 14px;
    border: 2px solid var(--c0);
  }
  .chip.auto {
    background: linear-gradient(135deg, var(--sig-plus) 50%, var(--sig-minus) 50%);
  }
  .share {
    margin: 0 4px;
  }
  @media (max-width: 760px) {
    .zoom .level,
    .name {
      display: none;
    }
    .share span {
      display: none;
    }
  }
  @media (max-width: 520px) {
    .zoom {
      display: none;
    }
  }
  /* Phones: everything has to fit in 320 px. (My circuits saves too, and the bench saves itself.) */
  @media (max-width: 420px) {
    .topbar,
    .group {
      gap: 0;
      padding: 0 2px;
    }
    .topbar .btn {
      min-width: 0;
      margin: 0;
      padding-inline: 4px;
    }
    .save {
      display: none;
    }
  }
</style>
