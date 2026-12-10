<script lang="ts">
  import { sfx } from '../../audio/sfx';
  import { emptyBench, firstCircuit } from '../../circuits/starters';
  import type { Circuit } from '../../engine';
  import Icon from '../components/Icon.svelte';
  import Modal from '../components/Modal.svelte';
  import { RenameCircuit } from '../state/commands';
  import { doc } from '../state/doc.svelte';
  import {
    deleteCircuit,
    listCircuits,
    loadCircuit,
    persistent,
    saveCircuit,
    type SavedCircuit,
  } from '../state/persist';
  import { exportCircuit, importCircuitFile } from '../state/share';
  import { toast } from '../state/toast.svelte';

  interface Props {
    open: boolean;
    onclose: () => void;
    /** A different circuit is now on the bench (the view re-fits). */
    onload: () => void;
  }
  let { open, onclose, onload }: Props = $props();

  let saved = $state<SavedCircuit[]>([]);
  let name = $state('');
  let fileInput: HTMLInputElement | undefined = $state();

  $effect(() => {
    if (!open) return;
    name = doc.circuit.name;
    void listCircuits().then((list) => (saved = list));
  });

  function replace(circuit: Circuit, savedId: string | null = null): void {
    doc.load(circuit, savedId);
    onload();
    onclose();
  }

  async function saveAs(): Promise<void> {
    const n = name.trim() || 'Untitled circuit';
    const copy = { ...doc.circuit, name: n };
    const entry = await saveCircuit(copy, doc.savedId && n === doc.circuit.name ? doc.savedId : undefined);
    if (n !== doc.circuit.name) doc.run(new RenameCircuit(doc.circuit.name, n));
    doc.savedId = entry.id;
    doc.dirtySinceSave = false;
    saved = await listCircuits();
    sfx.play('jingle');
    toast(`Saved “${entry.name}” to My circuits`, 'ok');
  }

  async function open_(entry: SavedCircuit): Promise<void> {
    const loaded = await loadCircuit(entry.id);
    if (!loaded) {
      toast('That save could not be read.', 'error');
      return;
    }
    replace(loaded.circuit, entry.id);
    sfx.play('discovery');
    if (loaded.problems.length) toast(`Opened, with repairs: ${loaded.problems[0]}`, 'warn', 6000);
  }

  async function remove(entry: SavedCircuit): Promise<void> {
    const loaded = await loadCircuit(entry.id);
    await deleteCircuit(entry.id);
    saved = await listCircuits();
    if (doc.savedId === entry.id) doc.savedId = null;
    sfx.play('remove');
    toast(`Deleted “${entry.name}”.`, 'info', 6000, {
      label: 'Undo',
      run: () => {
        if (loaded)
          void saveCircuit(loaded.circuit, entry.id).then(async () => (saved = await listCircuits()));
      },
    });
  }

  async function importFile(e: Event): Promise<void> {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const { circuit, problems } = await importCircuitFile(file);
    if (problems.length && !circuit.parts.length) {
      toast(problems[0]!, 'error', 6000);
      return;
    }
    replace(circuit);
    sfx.play('discovery');
    toast(
      problems.length ? `Imported, with repairs: ${problems[0]}` : `Imported “${circuit.name}”.`,
      problems.length ? 'warn' : 'ok',
      6000,
    );
  }

  const when = (t: number) =>
    new Date(t).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
</script>

<Modal {open} title="My circuits" {onclose} wide>
  <div class="save">
    <label class="field grow">
      <span>Save this circuit as</span>
      <input
        type="text"
        bind:value={name}
        maxlength="80"
        onkeydown={(e) => e.key === 'Enter' && void saveAs()}
      />
    </label>
    <button class="btn btn-primary" onclick={() => void saveAs()}><Icon name="save" size={16} /> Save</button>
  </div>
  {#if !persistent()}
    <p class="warn">
      This browser won't keep saves after the tab closes (private mode?). Export a file to keep your work.
    </p>
  {/if}

  <h3>Saved in this browser</h3>
  {#if saved.length}
    <ul class="list">
      {#each saved as entry (entry.id)}
        <li class:current={entry.id === doc.savedId}>
          <button class="open" onclick={() => void open_(entry)}>
            <b>{entry.name}</b>
            <span class="muted">{entry.parts} parts · {when(entry.updated)}</span>
          </button>
          <button
            class="btn btn-ghost btn-icon"
            aria-label="Delete {entry.name}"
            title="Delete"
            onclick={() => void remove(entry)}
          >
            <Icon name="trash" size={16} />
          </button>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted">Nothing saved yet. Your current circuit is autosaved, so you won't lose it.</p>
  {/if}

  <h3>Start again</h3>
  <div class="row">
    <button class="btn" onclick={() => replace(firstCircuit())}>
      <Icon name="led" size={16} /> First circuit
    </button>
    <button class="btn" onclick={() => replace(emptyBench())}>
      <Icon name="breadboard" size={16} /> Empty bench
    </button>
  </div>

  <h3>Files</h3>
  <div class="row">
    <button class="btn" onclick={() => fileInput?.click()}>
      <Icon name="upload" size={16} /> Import a file…
    </button>
    <button class="btn" onclick={() => exportCircuit(doc.circuit)}>
      <Icon name="download" size={16} /> Export this circuit
    </button>
    <input
      bind:this={fileInput}
      type="file"
      accept=".json,application/json"
      hidden
      onchange={(e) => void importFile(e)}
    />
  </div>
</Modal>

<style>
  .save {
    display: flex;
    gap: 8px;
    align-items: flex-end;
  }
  .grow {
    flex: 1;
  }
  h3 {
    margin: 18px 0 8px;
    font-size: 10px;
    color: var(--ui-accent);
  }
  .warn {
    color: var(--ui-warn);
    margin: 8px 0 0;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .list li {
    display: flex;
    align-items: center;
    gap: 4px;
    background: var(--c0);
    border-left: 4px solid transparent;
  }
  .list li.current {
    border-left-color: var(--ui-accent);
  }
  .open {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 10px;
    background: none;
    border: 0;
    color: var(--ui-text);
    font-family: var(--font-body);
    font-size: 17px;
    text-align: left;
    cursor: pointer;
  }
  .open:hover,
  .open:focus-visible {
    background: var(--ui-panel-hi);
  }
  .open b {
    font-weight: 400;
  }
  .open span {
    font-size: 15px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
