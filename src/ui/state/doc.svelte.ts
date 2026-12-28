/**
 * The circuit being edited, as reactive state (Svelte 5 runes).
 *
 * The circuit itself is a plain object (`$state.raw`): commands change it in place and then
 * bump `version`, which is what components and the canvas watch. This keeps big circuits
 * fast (no deep proxies) while staying fully reactive.
 */
import { compileNetlist, emptyCircuit, type Circuit, type Diagnostic, type Netlist } from '../../engine';
import { Scene } from '../bench/scene';
import { History, placeItems, type Command, type ItemIds, type Items } from './commands';
import { NO_SELECTION, selectionOf, selectionSize, type Selection } from './selection';

class CircuitDoc {
  circuit = $state.raw<Circuit>(emptyCircuit());
  /** Bumped on every change to the circuit (edits, undo, redo, load). */
  version = $state(0);
  selection = $state.raw<Selection>(NO_SELECTION);
  undoLabel = $state<string | null>(null);
  redoLabel = $state<string | null>(null);
  /** Problems found by checking the wiring (updated shortly after each change). */
  diagnostics = $state.raw<Diagnostic[]>([]);
  netlist = $state.raw<Netlist | null>(null);
  /** The circuit version `netlist` was compiled from. */
  netlistVersion = $state(-1);
  /** Edits that are not autosaved yet. */
  dirty = $state(false);
  /** Bumped every time a whole circuit is loaded (the canvas re-fits the view). */
  loads = $state(0);
  /** The "My circuits" entry this circuit was opened from or last saved to. */
  savedId = $state<string | null>(null);
  /**
   * Somebody worked on it since it was opened or last saved to My circuits, so it is worth
   * keeping. (Flipping a switch or burning an LED doesn't count.)
   */
  edited = $state(false);

  private history = new History();
  private cachedScene: Scene | null = null;
  private sceneVersion = -1;
  private compileTimer: ReturnType<typeof setTimeout> | null = null;

  /** Geometry of the current version of the circuit (rebuilt lazily). */
  get scene(): Scene {
    const v = this.version;
    if (!this.cachedScene || this.sceneVersion !== v || this.cachedScene.circuit !== this.circuit) {
      this.cachedScene = new Scene(this.circuit);
      this.sceneVersion = v;
    }
    return this.cachedScene;
  }

  /** Apply an edit (undoable). */
  run(cmd: Command): void {
    this.history.run(this.circuit, cmd);
    this.edited = true;
    this.changed();
  }

  /** Record an edit that is already in the circuit (a drag that was previewed live). */
  record(cmd: Command): void {
    this.history.record(cmd);
    this.edited = true;
    this.changed();
  }

  /**
   * Show items in another place while a drag is still going on: not saved, not an undo step
   * (the drag records one when it ends, or puts them back if it is cancelled).
   */
  preview(items: Items): void {
    placeItems(this.circuit, items);
    this.version++;
  }

  /** Stop the next edit from merging into the previous undo step. */
  seal(): void {
    this.history.seal();
  }

  undo(): string | null {
    const cmd = this.history.undo(this.circuit);
    if (!cmd) return null;
    this.pruneSelection();
    this.edited = true;
    this.changed();
    return cmd.label;
  }

  redo(): string | null {
    const cmd = this.history.redo(this.circuit);
    if (!cmd) return null;
    this.pruneSelection();
    this.edited = true;
    this.changed();
    return cmd.label;
  }

  /** Replace the whole circuit (new, open, import, share link). Clears the undo history. */
  load(circuit: Circuit, savedId: string | null = null, edited = false): void {
    this.circuit = circuit;
    this.savedId = savedId;
    this.history.clear();
    this.selection = NO_SELECTION;
    this.changed();
    // Autosave it, so a reload brings back this circuit (not the one before it).
    this.dirty = true;
    this.edited = edited;
    this.loads++;
    this.validateNow();
  }

  select(sel: Selection): void {
    this.selection = sel;
  }

  selectIds(ids: Partial<ItemIds>): void {
    this.selection = selectionOf(ids);
  }

  clearSelection(): void {
    if (selectionSize(this.selection)) this.selection = NO_SELECTION;
  }

  /** The single selected part id, if exactly one part (and nothing else) is selected. */
  get selectedPart(): string | null {
    const s = this.selection;
    return s.parts.size === 1 && !s.wires.size && !s.notes.size ? [...s.parts][0]! : null;
  }

  /**
   * The running circuit changed a part (a switch flipped, a fuse blew): save it, but don't
   * make it an undo step.
   */
  touchLive(): void {
    this.version++;
    this.dirty = true;
    this.scheduleValidate();
  }

  /** Call after a command changed the circuit. */
  changed(): void {
    this.version++;
    this.undoLabel = this.history.undoLabel;
    this.redoLabel = this.history.redoLabel;
    this.dirty = true;
    this.scheduleValidate();
  }

  private pruneSelection(): void {
    const s = this.selection;
    if (!selectionSize(s)) return;
    const c = this.circuit;
    const parts = new Set(c.parts.map((p) => p.id));
    const wires = new Set(c.wires.map((w) => w.id));
    const notes = new Set(c.notes.map((n) => n.id));
    this.selection = {
      parts: new Set([...s.parts].filter((id) => parts.has(id))),
      wires: new Set([...s.wires].filter((id) => wires.has(id))),
      notes: new Set([...s.notes].filter((id) => notes.has(id))),
    };
  }

  private scheduleValidate(): void {
    if (this.compileTimer) clearTimeout(this.compileTimer);
    this.compileTimer = setTimeout(() => this.validateNow(), 120);
  }

  /** Check the wiring now and publish what was found. */
  validateNow(): void {
    if (this.compileTimer) clearTimeout(this.compileTimer);
    this.compileTimer = null;
    const nl = compileNetlist(this.circuit);
    this.netlist = nl;
    this.netlistVersion = this.version;
    this.diagnostics = nl.diagnostics;
  }
}

export const doc = new CircuitDoc();
