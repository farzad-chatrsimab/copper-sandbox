<script lang="ts">
  import { onMount } from 'svelte';
  import { sfx } from '../../audio/sfx';
  import { emptyBench, firstCircuit } from '../../circuits/starters';
  import type { Circuit, Diagnostic } from '../../engine';
  import { BenchController } from '../bench/controller.svelte';
  import Icon from '../components/Icon.svelte';
  import Toasts from '../components/Toasts.svelte';
  import { router } from '../router.svelte';
  import { doc } from '../state/doc.svelte';
  import { problems } from '../state/problems.svelte';
  import { sim } from '../state/sim.svelte';
  import { loadAutosave, saveAutosave, saveCircuit } from '../state/persist';
  import { decodeCircuit } from '../state/share';
  import { toast } from '../state/toast.svelte';
  import BenchCanvas from './BenchCanvas.svelte';
  import CircuitsDialog from './CircuitsDialog.svelte';
  import Drawer from './Drawer.svelte';
  import Inspector from './Inspector.svelte';
  import ProblemsPanel from './ProblemsPanel.svelte';
  import ShareDialog from './ShareDialog.svelte';
  import RunBar from './RunBar.svelte';
  import ScopeDock from './ScopeDock.svelte';
  import Topbar from './Topbar.svelte';

  const NARROW = 900;
  const narrow = () => typeof window !== 'undefined' && window.innerWidth < NARROW;

  let focusToken = $state(0);
  let drawerOpen = $state(!narrow());
  let inspectorOpen = $state(!narrow());
  let dialog = $state<'circuits' | 'share' | null>(null);
  let remix = $state<string | null>(null);
  /** The oscilloscope shown big below the bench. */
  let bigScope = $state<string | null>(null);

  const ctl = new BenchController({
    inspect: () => openInspector(),
    editNote: () => openInspector(),
  });

  function openInspector(): void {
    inspectorOpen = true;
    if (narrow()) drawerOpen = false;
    focusToken++;
  }

  // ------------------------------------------------------------ loading

  function show(circuit: Circuit): void {
    ctl.cancel();
    ctl.pendingFit = true;
    doc.load(circuit);
  }

  async function loadFromRoute(query: Record<string, string>): Promise<void> {
    if (query.new === 'empty' || query.new === 'first') {
      show(query.new === 'empty' ? emptyBench() : firstCircuit());
      remix = null;
      router.go('#/sandbox', true);
      return;
    }
    if (query.build) {
      const decoded = decodeCircuit(query.build);
      router.go('#/sandbox', true);
      if (decoded) {
        show(decoded.circuit);
        remix = decoded.circuit.name;
        sfx.play('discovery');
        if (decoded.problems.length)
          toast(`Some parts of this link were repaired: ${decoded.problems[0]}`, 'warn', 6000);
        return;
      }
      toast('That share link is broken or cut short, so it could not be opened.', 'error', 6000);
    }
    if (query.scenario) {
      router.go('#/sandbox', true);
      toast('Starter scenarios are on their way. Here is your bench instead.', 'info');
    }
    // No instructions: keep the circuit in memory, or bring back the autosave.
    if (doc.loads > 0) return;
    const saved = await loadAutosave();
    show(saved ?? firstCircuit());
  }

  let lastQuery = '';
  $effect(() => {
    const q = router.route.query;
    const key = JSON.stringify(q);
    if (key === lastQuery) return;
    lastQuery = key;
    void loadFromRoute(q);
  });

  // ------------------------------------------------------------ autosave

  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let saving = $state(false);

  async function flush(): Promise<void> {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    if (!doc.dirty) return;
    doc.dirty = false;
    saving = true;
    try {
      await saveAutosave($state.snapshot(doc.circuit) as Circuit);
    } finally {
      saving = false;
    }
  }

  $effect(() => {
    void doc.version;
    if (!doc.dirty) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void flush(), 1000);
  });

  const broke = (part: string, why: Diagnostic) =>
    problems.announce(part, why, (id) => {
      doc.selectIds({ parts: [id] });
      ctl.focusParts([id], false);
    });

  onMount(() => {
    sim.start();
    sim.onbreak.add(broke);
    const hide = () => {
      if (document.visibilityState === 'hidden') void flush();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', hide);
    const resize = () => {
      // On small screens the side panels float over the bench, so keep at most one open.
      if (narrow() && drawerOpen && inspectorOpen) inspectorOpen = false;
    };
    window.addEventListener('resize', resize);
    return () => {
      sim.onbreak.delete(broke);
      sim.stop();
      void flush();
      ctl.cancel();
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('resize', resize);
    };
  });

  // ------------------------------------------------------------ commands

  function undo(): void {
    ctl.cancel();
    const label = doc.undo();
    if (label) {
      sfx.play('undo');
      ctl.status = `Undid: ${label}`;
    }
  }

  function redo(): void {
    ctl.cancel();
    const label = doc.redo();
    if (label) {
      sfx.play('undo');
      ctl.status = `Redid: ${label}`;
    }
  }

  async function quickSave(): Promise<void> {
    const entry = await saveCircuit($state.snapshot(doc.circuit) as Circuit, doc.savedId ?? undefined);
    doc.savedId = entry.id;
    doc.dirtySinceSave = false;
    sfx.play('jingle');
    toast(`Saved “${entry.name}” to My circuits`, 'ok');
  }

  async function keepRemix(): Promise<void> {
    await quickSave();
    remix = null;
  }

  function focusOn(parts: string[], wires: string[]): void {
    doc.selectIds({ parts, wires });
    if (parts.length) ctl.focusParts(parts);
  }

  function onKey(e: KeyboardEvent): void {
    if (dialog) return;
    const target = e.target as HTMLElement;
    const typing = !!target.closest?.('input, textarea, select, [contenteditable="true"]');
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && !typing) {
      const k = e.key.toLowerCase();
      if (k === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (k === 'y') {
        e.preventDefault();
        redo();
        return;
      }
    }
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void quickSave();
      return;
    }
    if (typing) return;
    // Bench keys only for the bench itself (and the page when nothing has focus).
    const onBench = target === document.body || (target.tagName === 'CANVAS' && !!target.closest('.bench'));
    if (!onBench) {
      if (e.key === 'Escape' && (ctl.placing || ctl.wiring)) ctl.cancel();
      return;
    }
    if (!mod && !e.altKey && simKey(e.key)) {
      e.preventDefault();
      return;
    }
    if (ctl.keyDown(e)) e.preventDefault();
  }

  /** Power and time keys: P power, K pause, . step, , step back. */
  function simKey(key: string): boolean {
    switch (key) {
      case 'p':
      case 'P':
        sim.togglePower();
        return true;
      case 'k':
      case 'K':
        sim.toggleRun();
        return true;
      case '.':
        sim.step();
        return true;
      case ',':
        sim.stepBack();
        return true;
    }
    return false;
  }

  function closeOnNarrow(): void {
    if (narrow()) drawerOpen = false;
  }

  function toggleDrawer(): void {
    drawerOpen = !drawerOpen;
    if (drawerOpen && narrow()) inspectorOpen = false;
  }

  function toggleInspector(): void {
    inspectorOpen = !inspectorOpen;
    if (inspectorOpen && narrow()) drawerOpen = false;
  }

  const selectionCount = $derived(
    doc.selection.parts.size + doc.selection.wires.size + doc.selection.notes.size,
  );
</script>

<svelte:window onkeydown={onKey} onkeyup={(e) => ctl.keyUp(e)} />

<div class="sandbox">
  <Topbar
    controller={ctl}
    {drawerOpen}
    {inspectorOpen}
    ontoggledrawer={toggleDrawer}
    ontoggleinspector={toggleInspector}
    onundo={undo}
    onredo={redo}
    onsave={() => void quickSave()}
    ondialog={(which) => (ctl.cancel(), (dialog = which))}
  />

  {#if remix}
    <div class="remix" role="status">
      <Icon name="star" size={16} />
      <span>
        You opened a shared circuit, <b>{remix}</b>. This copy is yours: change it, break it, remix it.
      </span>
      <button class="btn btn-sm btn-primary" onclick={() => void keepRemix()}>Save to My circuits</button>
      <button class="btn btn-sm btn-ghost btn-icon" aria-label="Dismiss" onclick={() => (remix = null)}>
        <Icon name="close" size={16} />
      </button>
    </div>
  {/if}

  <div class="main">
    {#if drawerOpen}
      <div class="side left"><Drawer controller={ctl} onpick={closeOnNarrow} /></div>
    {/if}
    <div class="center">
      <RunBar />
      <div class="stage">
        <BenchCanvas controller={ctl} />
      </div>
      {#if bigScope}
        <ScopeDock id={bigScope} onclose={() => (bigScope = null)} />
      {/if}
      <ProblemsPanel controller={ctl} onfocus={focusOn} />
    </div>
    {#if inspectorOpen}
      <div class="side right">
        <Inspector controller={ctl} {focusToken} {bigScope} onbigscope={(id) => (bigScope = id)} />
      </div>
    {/if}
  </div>

  <footer class="status">
    <span class="hint">
      {ctl.status ||
        'Drag parts from the drawer onto the breadboard, then drag from hole to hole to wire them up.'}
    </span>
    <span class="muted count">
      {selectionCount ? `${selectionCount} selected · ` : ''}{doc.circuit.parts.length} parts
    </span>
    <span class="saved muted" title="Your circuit is autosaved in this browser">
      {saving || doc.dirty ? 'Saving…' : 'Autosaved'}
    </span>
  </footer>

  <CircuitsDialog
    open={dialog === 'circuits'}
    onclose={() => (dialog = null)}
    onload={() => (ctl.cancel(), (ctl.pendingFit = true), (remix = null))}
  />
  <ShareDialog open={dialog === 'share'} onclose={() => (dialog = null)} />
  <Toasts />
</div>

<style>
  .sandbox {
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .remix {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 12px;
    background: var(--ui-panel-hi);
    color: var(--ui-text);
    border-bottom: 2px solid var(--c0);
    font-size: 16px;
  }
  .remix span {
    flex: 1;
  }
  .main {
    flex: 1;
    min-height: 0;
    display: flex;
    position: relative;
  }
  .center {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .stage {
    flex: 1;
    min-height: 0;
    position: relative;
  }
  .side {
    flex: none;
    min-height: 0;
  }
  .side.left {
    width: 236px;
  }
  .side.right {
    width: 312px;
  }
  .status {
    display: flex;
    gap: 16px;
    align-items: center;
    height: 28px;
    padding: 0 10px;
    background: var(--ui-panel);
    border-top: 2px solid var(--c0);
    font-size: 15px;
    white-space: nowrap;
  }
  .hint {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  @media (max-width: 900px) {
    .side {
      position: absolute;
      top: 0;
      bottom: 0;
      z-index: 10;
      box-shadow: 6px 0 0 0 rgb(0 0 0 / 0.35);
    }
    .side.left {
      left: 0;
      width: min(280px, 86vw);
    }
    .side.right {
      right: 0;
      width: min(340px, 92vw);
      box-shadow: -6px 0 0 0 rgb(0 0 0 / 0.35);
    }
    .status .count {
      display: none;
    }
  }
</style>
