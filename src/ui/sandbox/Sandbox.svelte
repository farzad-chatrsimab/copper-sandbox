<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { sfx } from '../../audio/sfx';
  import { emptyBench, firstCircuit } from '../../circuits/starters';
  import { findChallenge } from '../../content/challenges';
  import { findScenario } from '../../content/scenarios';
  import { cloneCircuit, type Circuit, type Diagnostic } from '../../engine';
  import { BenchController } from '../bench/controller.svelte';
  import Icon from '../components/Icon.svelte';
  import Toasts from '../components/Toasts.svelte';
  import { setReader } from '../links';
  import { router } from '../router.svelte';
  import { closeUpOf } from '../inside';
  import { doc } from '../state/doc.svelte';
  import { judge } from '../state/judge.svelte';
  import { problems } from '../state/problems.svelte';
  import { reader } from '../state/reader.svelte';
  import { sim } from '../state/sim.svelte';
  import { lesson } from '../state/lesson.svelte';
  import { loadAutosave, putAside, saveAutosave, saveCircuit, takeBack, type Bench } from '../state/persist';
  import { decodeCircuit } from '../state/share';
  import { toast } from '../state/toast.svelte';
  import { settings } from '../state/settings.svelte';
  import { story } from '../state/story.svelte';
  import { DiagramController } from '../views/diagram.svelte';
  import ChargesView from '../views/ChargesView.svelte';
  import SchematicView from '../views/SchematicView.svelte';
  import BenchCanvas from './BenchCanvas.svelte';
  import CircuitsDialog from './CircuitsDialog.svelte';
  import CloseUpDock from './CloseUpDock.svelte';
  import DiscoveryCard from './DiscoveryCard.svelte';
  import Drawer from './Drawer.svelte';
  import Inspector from './Inspector.svelte';
  import LessonPanel from './LessonPanel.svelte';
  import Narration from './Narration.svelte';
  import ProblemsPanel from './ProblemsPanel.svelte';
  import ReaderDialog from './ReaderDialog.svelte';
  import ShareDialog from './ShareDialog.svelte';
  import RunBar from './RunBar.svelte';
  import ScopeDock from './ScopeDock.svelte';
  import Topbar from './Topbar.svelte';
  import ViewSwitch, { VIEWS, type View } from './ViewSwitch.svelte';

  // How much room there is. (The styles at the end go by the very same limits.)
  const narrow = new MediaQuery('max-width: 899.98px');
  const flat = new MediaQuery('max-height: 499.98px');
  /** The bench is worked with fingers here, and not with a mouse. */
  const finger = new MediaQuery('pointer: coarse');
  let windowWidth = $state(typeof window === 'undefined' ? 1280 : window.innerWidth);
  let windowHeight = $state(typeof window === 'undefined' ? 800 : window.innerHeight);
  /** The side panels float over the bench. */
  const small = $derived(narrow.current);
  /** A phone on its side: what is shown below the view elsewhere covers it here. */
  const low = $derived(flat.current);
  /** The things to try have a column of their own, not just a strip above the view. */
  const beside = $derived(!small || (low && windowWidth > 640));

  let focusToken = $state(0);
  let drawerOpen = $state(!narrow.current);
  /** Out of the way while a part is pulled out of it, on a small screen. */
  let drawerAway = $state(false);
  let inspectorOpen = $state(!narrow.current);
  /** Which of them were open when the window got small (when a tablet was turned, say). */
  let before: { drawer: boolean; inspector: boolean } | null = null;
  let wasSmall = narrow.current;
  $effect(() => {
    if (small === wasSmall) return;
    wasSmall = small;
    // They would cover the bench now. They come back when there is room for them again.
    if (small) before = untrack(() => ({ drawer: drawerOpen, inspector: inspectorOpen }));
    drawerOpen = !small && (before?.drawer ?? true);
    inspectorOpen = !small && (before?.inspector ?? true);
  });
  let dialog = $state<'circuits' | 'share' | null>(null);
  // Whatever links to the Field Guide from here opens it over the bench.
  setReader((id) => {
    ctl.cancel();
    reader.show(id);
    sfx.play('click');
  });
  let remix = $state<string | null>(null);
  /** Shown below the bench: an oscilloscope with a big screen, or the inside of a part. */
  let bigScope = $state<string | null>(null);
  let inside = $state<string | null>(null);

  function showScope(id: string | null): void {
    bigScope = id;
    if (!id) return;
    inside = null;
    clearView();
  }

  function lookInside(id: string | null): void {
    inside = id;
    if (!id) return;
    bigScope = null;
    clearView();
    sfx.play('click');
  }

  /** On a small screen the inspector would cover what was just opened, and a lesson takes its room. */
  function clearView(): void {
    if (small) inspectorOpen = false;
    if (!beside || windowWidth < 820) lesson.open = false;
  }

  /** The other way round. */
  function unfoldLesson(): void {
    lesson.open = true;
    if (!beside) inside = bigScope = null;
    else if (small) drawerOpen = false;
    sfx.play('click');
  }

  /** Something is open below the view. (The part may be gone by now.) */
  const docked = $derived.by((): boolean => {
    void doc.version;
    return doc.circuit.parts.some((p) => p.id === inside || p.id === bigScope);
  });

  /** The selected part, if there is something to see inside it. */
  const opened = $derived.by((): string | null => {
    void doc.version;
    const id = doc.selectedPart;
    const part = id ? doc.circuit.parts.find((p) => p.id === id) : null;
    return part && closeUpOf(part.type) ? part.id : null;
  });

  // Once open, it follows whatever is selected.
  $effect(() => {
    if (opened && inside && opened !== inside) inside = opened;
  });

  /** The I key: open or close the close-up. */
  function toggleInside(): void {
    if (inside) lookInside(null);
    else if (opened) lookInside(opened);
    else ctl.status = 'Select a part first, then press I to look inside it.';
  }

  const ctl = new BenchController({
    inspect: () => openInspector(),
    editNote: () => openInspector(),
  });

  let view = $state<View>('bench');
  /** Each drawing keeps its own place and size. */
  const drawings = {
    schematic: new DiagramController(() => openInspector()),
    charges: new DiagramController(() => openInspector()),
  };
  const diagram = $derived(view === 'bench' ? null : drawings[view]);
  const benchShown = $derived(view === 'bench' || settings.data.sideBySide);
  /** With two views on screen: the one last used, which is what the zoom buttons work on. */
  let pane = $state<'bench' | 'diagram'>('bench');
  const active = $derived(!diagram || (benchShown && pane === 'bench') ? ctl : diagram);

  function look(next: View): void {
    if (next !== 'bench' && !settings.data.sideBySide) ctl.cancel();
    view = next;
    pane = next === 'bench' ? 'bench' : 'diagram';
  }

  // ------------------------------------------------------------ what goes on, and what there is to see

  const narration = $derived(settings.data.narration);
  let centerWidth = $state(0);
  /** Where there is little room, a close-up tells its own story. */
  const stripShown = $derived(narration && !(docked && (centerWidth < 540 || windowHeight < 640)));
  let stripHeight = $state(0);

  // One look at the bench for every picture that the simulation sends.
  $effect(() => {
    void sim.live;
    void narration;
    untrack(() => story.look());
  });

  const telling = $derived(narration && !!sim.live);
  $effect(() => {
    if (!telling) return;
    const timer = setInterval(() => story.wait(), 200);
    return () => clearInterval(timer);
  });

  // Two discoveries are about looking.
  $effect(() => {
    if (sim.live && view === 'charges') untrack(() => story.discover('charges'));
  });
  $effect(() => {
    if (sim.live && inside) untrack(() => story.discover('inside'));
  });

  /** The T key, and the button that asks what is happening. */
  function toggleNarration(): void {
    settings.data.narration = !narration;
    sfx.play('click');
  }

  function openInspector(): void {
    inspectorOpen = true;
    if (small) drawerOpen = false;
    focusToken++;
  }

  // ------------------------------------------------------------ loading

  /** What is on the bench now or, just after the page was opened, what was there last time. */
  async function currentBench(): Promise<Bench | null> {
    if (!doc.loads) return loadAutosave();
    return { circuit: doc.circuit, savedId: doc.savedId, edited: doc.edited, lesson: lesson.current };
  }

  function show(bench: Bench): void {
    ctl.cancel();
    ctl.pendingFit = true;
    remix = null;
    reader.close();
    problems.hush();
    judge.clear();
    lesson.current = bench.lesson;
    lesson.open = true;
    doc.load(bench.circuit, bench.savedId, bench.edited);
    // The things to try need the room more than the drawer does. A challenge needs both.
    if (bench.lesson?.kind === 'scenario') drawerOpen = false;
    else if (bench.lesson && !small) drawerOpen = true;
    void flush();
  }

  /**
   * Put another circuit on the bench. The one that is there is put aside if somebody worked on
   * it and hasn't saved it, so it can be brought back.
   */
  async function open(circuit: Circuit, more: Partial<Omit<Bench, 'circuit'>> = {}): Promise<void> {
    const before = await currentBench();
    show({ savedId: null, edited: false, lesson: null, ...more, circuit });
    if (!before?.edited || !before.circuit.parts.length) return;
    const kept = await putAside({ ...before, circuit: cloneCircuit(before.circuit) });
    toast(`Your bench “${kept.name}” was put aside.`, 'info', 8000, {
      label: 'Bring it back',
      run: () => void bringBack(kept.id),
    });
  }

  async function bringBack(id: string): Promise<void> {
    const bench = await takeBack(id);
    if (bench) await open(bench.circuit, bench);
    else toast('That one could not be read any more.', 'error');
  }

  /** Load a ready-made circuit or a challenge, with its card. False when there is none of that name. */
  async function openLesson(query: Record<string, string>, solved = false): Promise<boolean> {
    const scenario = findScenario(query.scenario);
    const challenge = findChallenge(query.challenge);
    if (scenario) await open(scenario.circuit(), { lesson: { kind: 'scenario', id: scenario.id } });
    else if (challenge)
      await open(challenge.bench(solved), { lesson: { kind: 'challenge', id: challenge.id } });
    return !!(scenario ?? challenge);
  }

  /** Load it once more, as it was at first or, for a challenge, solved. */
  function restartLesson(solved = false): void {
    const { kind, id } = lesson.current ?? {};
    if (kind) void openLesson({ [kind]: id! }, solved);
  }

  async function loadFromRoute(query: Record<string, string>): Promise<void> {
    // The link has done its work. (Not before the bench is saved: somebody may reload the page.)
    const done = async (): Promise<void> => {
      await flush();
      if (router.route.query === query) router.go('#/sandbox', true);
    };
    if (query.new === 'empty' || query.new === 'first') {
      await open(query.new === 'empty' ? emptyBench() : firstCircuit());
      return done();
    }
    if (query.build) {
      const decoded = decodeCircuit(query.build);
      if (decoded) {
        await open(decoded.circuit);
        void done();
        remix = decoded.circuit.name;
        sfx.play('discovery');
        if (decoded.problems.length)
          toast(`Some parts of this link were repaired: ${decoded.problems[0]}`, 'warn', 6000);
        return;
      }
      toast('That share link is broken or cut short, so it could not be opened.', 'error', 6000);
    }
    if (query.scenario || query.challenge) {
      if (await openLesson(query)) return done();
      const what = query.scenario ? 'ready-made circuit' : 'challenge';
      toast(`There is no ${what} of that name. Here is your bench instead.`, 'warn', 6000);
    }
    // No instructions: keep the circuit in memory, or bring back the autosave.
    if (!doc.loads)
      show((await loadAutosave()) ?? { circuit: firstCircuit(), savedId: null, edited: false, lesson: null });
    if (Object.keys(query).length) await done();
  }

  /**
   * Fetching the bench from the browser's storage takes a moment. Until then there is nothing to
   * see: an empty bench would say "drag a part here", and somebody might even do it. (Should the
   * storage never answer, that is better than nothing.)
   */
  let waited = $state(false);
  const ready = $derived(doc.loads > 0 || waited);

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
  let saved = Promise.resolve();

  /** Save now what there is to save. Resolves when it is done. */
  function flush(): Promise<void> {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    if (doc.dirty) saved = save();
    return saved;
  }

  async function save(): Promise<void> {
    doc.dirty = false;
    saving = true;
    try {
      await saveAutosave({
        circuit: $state.snapshot(doc.circuit) as Circuit,
        savedId: doc.savedId,
        edited: doc.edited,
        lesson: lesson.current,
      });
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
    const patience = setTimeout(() => (waited = true), 1500);
    const hide = () => {
      if (document.visibilityState === 'hidden') void flush();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', hide);
    return () => {
      clearTimeout(patience);
      sim.onbreak.delete(broke);
      sim.stop();
      judge.clear();
      reader.close();
      void flush();
      ctl.cancel();
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', hide);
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
    doc.edited = false;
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
    if (dialog || reader.id) return;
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
    const other = VIEWS[Number(e.key) - 1];
    if (other && !mod && !e.altKey) {
      e.preventDefault();
      look(other.id);
      return;
    }
    // (A button that was just clicked has no use for these letters.)
    if (!mod && !e.altKey && pageKey(e.key)) {
      e.preventDefault();
      return;
    }
    // The other keys are for the view that has the focus (or for the page when nothing has).
    const canvas = target.tagName === 'CANVAS' ? target : null;
    const on = canvas?.closest('.bench') ? ctl : canvas?.closest('.diagram') ? diagram : null;
    // (The buttons that choose a view count as part of it, but Space and Enter press them.)
    const beside = !!target.closest('.views') && e.key !== ' ' && e.key !== 'Enter';
    if (!on && !beside && target !== document.body) {
      if (e.key === 'Escape' && (ctl.placing || ctl.wiring)) ctl.cancel();
      return;
    }
    if ((on ?? active).keyDown(e)) e.preventDefault();
  }

  /** The keys for the whole page: P power, K pause, . step, , step back, I inside, T tell. */
  function pageKey(key: string): boolean {
    switch (key) {
      case 'i':
      case 'I':
        toggleInside();
        return true;
      case 't':
      case 'T':
        toggleNarration();
        return true;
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

  /** A part was taken from the drawer: it can only be put down on the bench. */
  function picked(held: boolean): void {
    // (As long as the pointer holds it, its events go to the drawer. So that has to stay.)
    if (small && held) drawerAway = true;
    else if (small) drawerOpen = false;
    if (!benchShown) look('bench');
  }

  function released(): void {
    if (drawerAway) drawerOpen = false;
    drawerAway = false;
  }

  function toggleDrawer(): void {
    drawerOpen = !drawerOpen;
    if (!drawerOpen || !small) return;
    inspectorOpen = false;
    if (beside) lesson.open = false;
  }

  function toggleInspector(): void {
    inspectorOpen = !inspectorOpen;
    if (inspectorOpen && small) drawerOpen = false;
  }

  const lessonShown = $derived(lesson.open && !!lesson.current);
  const onChallenge = $derived(lesson.current?.kind === 'challenge');

  /** The circuit stays; only its card goes. */
  function endLesson(): void {
    lesson.current = null;
    doc.dirty = true;
    sfx.play('click');
  }

  const selectionCount = $derived(
    doc.selection.parts.size + doc.selection.wires.size + doc.selection.notes.size,
  );
</script>

<svelte:window
  onkeydown={onKey}
  onkeyup={(e) => ctl.keyUp(e)}
  bind:innerWidth={windowWidth}
  bind:innerHeight={windowHeight}
/>

{#snippet lessonPanel(strip: boolean)}
  <LessonPanel {strip} onrestart={() => restartLesson()} onshow={() => restartLesson(true)} />
{/snippet}

<!-- (The messages leave the narrator's words free.) -->
<div class="sandbox" style:--toasts-bottom={stripShown ? `${76 + stripHeight}px` : null}>
  <Topbar
    controller={ctl}
    view={active}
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
    {#if drawerOpen || (lessonShown && beside)}
      <div class="side left" class:wide={lessonShown && beside} class:away={drawerAway}>
        {#if lessonShown && beside}{@render lessonPanel(false)}{/if}
        {#if drawerOpen}<Drawer controller={ctl} onpick={picked} onrelease={released} />{/if}
      </div>
    {/if}
    <div class="center" bind:clientWidth={centerWidth}>
      <RunBar />
      {#if lessonShown && !beside}{@render lessonPanel(true)}{/if}
      <div class="work">
        <div class="stage">
          {#if ready && benchShown}
            <div class="pane" onfocusin={() => (pane = 'bench')}><BenchCanvas controller={ctl} /></div>
          {/if}
          {#if ready && view === 'schematic'}
            <div class="pane" onfocusin={() => (pane = 'diagram')}>
              <SchematicView controller={drawings.schematic} />
            </div>
          {:else if ready && view === 'charges'}
            <div class="pane" onfocusin={() => (pane = 'diagram')}>
              <ChargesView controller={drawings.charges} />
            </div>
          {/if}
          <ViewSwitch {view} onview={look} />
          {#if lesson.current && !lesson.open}
            <div class="lesson">
              <button class="btn btn-sm" onclick={unfoldLesson}>
                <Icon name={onChallenge ? 'flag' : 'layers'} size={16} />
                {onChallenge ? 'The challenge' : 'Things to try'}
              </button>
              <button
                class="btn btn-sm btn-icon"
                aria-label="Done with the {onChallenge ? 'challenge' : 'things to try'}"
                title="Done with it"
                onclick={endLesson}
              >
                <Icon name="close" size={16} />
              </button>
            </div>
          {/if}
        </div>
        {#if stripShown}
          <Narration onfocus={focusOn} bind:height={stripHeight} />
        {/if}
        {#if bigScope}
          <ScopeDock id={bigScope} onclose={() => (bigScope = null)} />
        {/if}
        {#if inside}
          <CloseUpDock id={inside} onclose={() => lookInside(null)} />
        {/if}
      </div>
      <div class="checks">
        <ProblemsPanel controller={ctl} onfocus={focusOn} />
        <button
          class="btn btn-sm ask"
          aria-pressed={narration}
          aria-label="What's happening?"
          title="Read in words what goes on while the power is on (T)"
          onclick={toggleNarration}
        >
          <Icon name="speech" size={16} /> <span class="words">What's happening?</span>
        </button>
      </div>
    </div>
    {#if inspectorOpen}
      <div class="side right">
        <Inspector
          controller={ctl}
          {focusToken}
          {bigScope}
          onbigscope={showScope}
          {inside}
          oninside={lookInside}
        />
      </div>
    {/if}
  </div>

  <footer class="status">
    <span class="hint">
      {(benchShown && ctl.status) ||
        diagram?.status ||
        (view !== 'bench'
          ? finger.current
            ? 'Tap a line or a part to see what it is.'
            : 'Drag to move the picture, scroll to zoom. Point at a line or a part to see what it is.'
          : finger.current
            ? 'Two fingers move and enlarge the bench. Drag from hole to hole for a wire.'
            : 'Drag parts from the drawer onto the breadboard, then drag from hole to hole to wire them up.')}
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
    onopen={(circuit, savedId) => void open(circuit, { savedId })}
    onbringback={(id) => void bringBack(id)}
  />
  <ShareDialog open={dialog === 'share'} onclose={() => (dialog = null)} />
  <ReaderDialog />
  <Toasts>
    {#if story.shown}
      {#key story.shown}<DiscoveryCard found={story.shown} small={windowWidth < 600 || low} />{/key}
    {/if}
  </Toasts>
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
  .work {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    position: relative;
    overflow: hidden;
  }
  /* What is below it has to make do with the rest. */
  .stage {
    flex: 1;
    min-height: 180px;
    position: relative;
    display: flex;
    gap: 2px;
    background: var(--c0);
  }
  .pane {
    flex: 1;
    min-width: 0;
    min-height: 0;
  }
  .side {
    flex: none;
    min-height: 0;
  }
  .side.left {
    width: 236px;
    display: flex;
    flex-direction: column;
  }
  .side.left.wide {
    width: clamp(256px, 26vw, 300px);
  }
  .side.right {
    width: clamp(276px, 27vw, 312px);
  }
  .checks {
    --bar-right: 176px;
    position: relative;
  }
  .ask {
    position: absolute;
    top: 3px;
    right: 6px;
  }
  .ask[aria-pressed='true'] {
    --btn-fg: var(--ui-accent);
  }
  .lesson {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 4;
    display: flex;
    gap: 2px;
    padding: 2px;
    background: var(--c0);
    box-shadow: 3px 3px 0 0 rgb(0 0 0 / 0.35);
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
  @media (max-width: 600px) {
    .checks {
      --bar-right: 44px;
    }
    .words {
      display: none;
    }
  }
  @media (max-width: 899.98px) {
    .stage {
      flex-direction: column;
    }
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
    .side.away {
      opacity: 0;
      pointer-events: none;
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
  /* A phone on its side. */
  @media (max-height: 499.98px) {
    .stage {
      min-height: 0;
    }
    .side.left.wide {
      position: static;
      width: 280px;
      box-shadow: none;
    }
  }
</style>
