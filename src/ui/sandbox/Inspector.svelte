<script lang="ts">
  import { tick } from 'svelte';
  import { sfx } from '../../audio/sfx';
  import { entryOfPart } from '../../content/guide';
  import {
    bandName,
    formatSI,
    legName,
    PART_DEFS,
    pointKey,
    resistorBands,
    type Band,
    type NoteInstance,
    type PartInstance,
    type PropSpec,
    type PropValue,
    type WireInstance,
  } from '../../engine';
  import { BAND, SLOT } from '../../styles/palette';
  import type { BenchController } from '../bench/controller.svelte';
  import { describePoint } from '../bench/scene';
  import { WIRE_COLORS } from '../bench/sprites';
  import GuideLink from '../components/GuideLink.svelte';
  import Icon from '../components/Icon.svelte';
  import { partValue } from '../describe';
  import { closeUpOf } from '../inside';
  import { ChangeItems, cloneNote, clonePart, cloneWire, RenameCircuit } from '../state/commands';
  import { doc } from '../state/doc.svelte';
  import { finger } from '../state/finger';
  import { problems } from '../state/problems.svelte';
  import LiveReadings from './LiveReadings.svelte';
  import MeterPanel from './MeterPanel.svelte';
  import NumberField from './NumberField.svelte';
  import ProblemCard from './ProblemCard.svelte';
  import ScopePanel from './ScopePanel.svelte';
  import { partPreview } from './preview';

  interface Props {
    controller: BenchController;
    /** Bumped to move the focus into the inspector (double-click, Enter). */
    focusToken: number;
    /** The oscilloscope shown big below the bench, if any. */
    bigScope: string | null;
    onbigscope: (id: string | null) => void;
    /** The part whose inside is shown below the bench, if any. */
    inside: string | null;
    oninside: (id: string | null) => void;
  }
  let { controller: ctl, focusToken, bigScope, onbigscope, inside, oninside }: Props = $props();

  let root: HTMLElement;

  const part = $derived.by((): PartInstance | null => {
    void doc.version;
    const id = doc.selectedPart;
    return id ? (doc.circuit.parts.find((p) => p.id === id) ?? null) : null;
  });

  const wire = $derived.by((): WireInstance | null => {
    void doc.version;
    const s = doc.selection;
    if (s.wires.size !== 1 || s.parts.size || s.notes.size) return null;
    const id = [...s.wires][0];
    return doc.circuit.wires.find((w) => w.id === id) ?? null;
  });

  const note = $derived.by((): NoteInstance | null => {
    void doc.version;
    const s = doc.selection;
    if (s.notes.size !== 1 || s.parts.size || s.wires.size) return null;
    const id = [...s.notes][0];
    return doc.circuit.notes.find((n) => n.id === id) ?? null;
  });

  const count = $derived(doc.selection.parts.size + doc.selection.wires.size + doc.selection.notes.size);
  const def = $derived(part ? PART_DEFS[part.type] : undefined);
  const label = $derived(part ? (doc.scene.labels.get(part.id) ?? part.id) : '');
  /** What is wrong with it: broken, pushed too hard, wired up oddly. */
  const wrong = $derived(part ? problems.about(part.id) : []);

  $effect(() => {
    void focusToken;
    if (!focusToken) return;
    void tick().then(() => {
      if (!root) return;
      const field = root.querySelector<HTMLElement>('input, textarea, select, button');
      // On a phone, a field brings up a keyboard that covers half of this. (A note is there to be
      // written on.)
      (finger.current && !root.querySelector('textarea') ? root : field)?.focus();
    });
  });

  // ---------------------------------------------------------------- editing

  function changePart(next: PartInstance, label: string, mergeKey: string | null = null): void {
    if (!part) return;
    doc.run(
      new ChangeItems(
        label,
        { parts: [part], wires: [], notes: [] },
        { parts: [next], wires: [], notes: [] },
        mergeKey,
      ),
    );
  }

  function setProp(spec: PropSpec, value: PropValue): void {
    if (!part || part.props[spec.key] === value) return;
    const next = clonePart(part);
    next.props[spec.key] = value;
    changePart(next, `Change ${spec.label.toLowerCase()}`, `prop:${part.id}:${spec.key}`);
    sfx.play('tick');
  }

  /** Several settings at once, from the panel of an instrument. */
  function setProps(props: PartInstance['props'], what: string): void {
    if (!part) return;
    const next = clonePart(part);
    Object.assign(next.props, props);
    changePart(next, what, `prop:${part.id}:${Object.keys(props).join()}`);
  }

  function setLabel(text: string): void {
    if (!part) return;
    const t = text.trim().slice(0, 12);
    if (!t || t === part.label) return;
    changePart({ ...clonePart(part), label: t }, 'Rename part', `label:${part.id}`);
  }

  function setWireColor(slot: number): void {
    if (!wire || wire.color === slot) return;
    const next = cloneWire(wire);
    next.color = slot;
    doc.run(
      new ChangeItems(
        'Recolour wire',
        { parts: [], wires: [wire], notes: [] },
        { parts: [], wires: [next], notes: [] },
      ),
    );
    ctl.wireColor = slot;
    sfx.play('tick');
  }

  function straighten(): void {
    if (!wire?.path) return;
    const next = cloneWire(wire);
    delete next.path;
    doc.run(
      new ChangeItems(
        'Straighten wire',
        { parts: [], wires: [wire], notes: [] },
        { parts: [], wires: [next], notes: [] },
      ),
    );
  }

  function setNote(patch: Partial<NoteInstance>, label: string): void {
    if (!note) return;
    const next = { ...cloneNote(note), ...patch };
    doc.run(
      new ChangeItems(
        label,
        { parts: [], wires: [], notes: [note] },
        { parts: [], wires: [], notes: [next] },
        `note:${note.id}:${label}`,
      ),
    );
  }

  function rename(text: string): void {
    const t = text.trim().slice(0, 80) || 'Untitled circuit';
    if (t !== doc.circuit.name) doc.run(new RenameCircuit(doc.circuit.name, t));
  }

  // ---------------------------------------------------------------- what the legs touch

  /** Where each leg is and what it is joined to. */
  const legInfo = $derived.by(() => {
    void doc.version;
    if (!part) return [];
    const scene = doc.scene;
    const shape = scene.byId.get(part.id);
    const nl = doc.netlist;
    const ci = nl?.partIndex.get(part.id);
    const compiled = ci !== undefined ? nl!.parts[ci] : undefined;
    return (shape?.legs ?? []).map((leg, i) => {
      const hole = scene.hole(leg.x, leg.y);
      const where = hole
        ? `in ${describePoint(scene, leg.x, leg.y)}`
        : scene.endsAt.has(pointKey(leg.x, leg.y))
          ? 'a wire is clipped on'
          : (scene.legsAt.get(pointKey(leg.x, leg.y)) ?? []).length > 1
            ? 'touching another leg'
            : 'not plugged in';
      const others: string[] = [];
      const netIndex = compiled?.legs[i]?.net;
      if (nl && netIndex !== undefined && netIndex >= 0) {
        for (const l of nl.nets[netIndex]?.legs ?? []) {
          const other = nl.parts[l.part];
          if (!other || (other.id === part.id && l.leg === i)) continue;
          others.push(`${other.label} ${legName(other.legs[l.leg]?.label ?? '')}`.trim());
        }
      }
      // (A leg that may be left out is nothing to worry about.)
      const loose = where === 'not plugged in' && !leg.optional;
      return { name: leg.label, where, others, loose };
    });
  });

  // ---------------------------------------------------------------- resistor bands

  function bandSlot(b: Band): number {
    if (b.kind === 'digit') return BAND.digits[b.digit]!;
    if (b.kind === 'mult') return b.exp === -1 ? BAND.gold : b.exp === -2 ? BAND.silver : BAND.digits[b.exp]!;
    return b.pct === 1
      ? BAND.digits[1]!
      : b.pct === 2
        ? BAND.digits[2]!
        : b.pct === 10
          ? BAND.silver
          : BAND.gold;
  }

  const bands = $derived(
    part?.type === 'resistor'
      ? resistorBands(Number(part.props.ohms) || 220, Number(part.props.tol) || 5)
      : null,
  );

  const NOTE_COLORS = [SLOT.AMBER, SLOT.LIME, SLOT.PATINA, SLOT.SKY, SLOT.COPPER, SLOT.BONE];

  /** Settings that an instrument's own panel has knobs for. */
  const ON_PANEL: Record<string, readonly string[]> = {
    meter: ['dial'],
    scope: ['time', 'volts1', 'volts2', 'zero1', 'zero2'],
  };
  const visibleProps = $derived(
    def ? def.props.filter((p) => !p.hidden && !ON_PANEL[def.type]?.includes(p.key)) : [],
  );
</script>

<aside class="inspector scroll" aria-label="Inspector" tabindex="-1" bind:this={root}>
  {#if part && def}
    <header class="head">
      <span class="pic">
        <canvas use:partPreview={{ type: part.type, props: part.props, box: 56 }}></canvas>
      </span>
      <div class="title">
        <input
          class="name"
          type="text"
          aria-label="Label"
          value={label}
          maxlength="12"
          onchange={(e) => setLabel((e.currentTarget as HTMLInputElement).value)}
        />
        <span class="type">{def.name}</span>
        {#if partValue(part)}<span class="value mono">{partValue(part)}</span>{/if}
      </div>
    </header>
    <p class="blurb">{def.blurb}</p>
    {@const page = entryOfPart(part.type)}
    <div class="more">
      {#if closeUpOf(part.type)}
        {@const open = inside === part.id}
        <button
          class="btn btn-sm look"
          aria-pressed={open}
          title="{open ? 'Close the close-up' : 'What goes on in there?'} (I)"
          onclick={() => oninside(open ? null : part.id)}
        >
          <Icon name="dive" size={16} /> Look inside
        </button>
      {/if}
      {#if page}
        <GuideLink class="btn btn-sm" title="What it is for, and how it works" id={page.id}>
          <Icon name="book" size={16} /> Read about it
        </GuideLink>
      {/if}
    </div>

    {#if wrong.length}
      <section aria-label="Problems with {label}">
        {#each wrong as d (d.key)}
          <ProblemCard problem={d} controller={ctl} />
        {/each}
      </section>
    {/if}

    {#if part.type === 'meter'}
      <MeterPanel {part} onset={setProps} />
    {:else if part.type === 'scope'}
      {@const big = bigScope === part.id}
      {#if big}
        <button class="btn btn-sm" onclick={() => onbigscope(null)}>
          <Icon name="close" size={16} /> Put the big screen away
        </button>
      {:else}
        <ScopePanel {part} onset={setProps} onbig={() => onbigscope(part.id)} />
      {/if}
    {/if}
    {#if def.category !== 'board'}<LiveReadings {part} />{/if}

    {#if bands}
      <section>
        <h3>Colour code</h3>
        <div class="bands" aria-hidden="true">
          {#each bands as b, i (i)}
            <span class="band" style:background="var(--c{bandSlot(b)})"></span>
          {/each}
        </div>
        <p class="small">
          {bands.map(bandName).join(' · ')} = <b>{formatSI(Number(part.props.ohms) || 0, 'Ω')}</b>
          ±{part.props.tol ?? 5} %
        </p>
      </section>
    {/if}

    {#if visibleProps.length}
      <section>
        <h3>Settings</h3>
        {#each visibleProps as spec (spec.key)}
          {@const v = part.props[spec.key] ?? spec.default}
          <div class="field">
            <span>{spec.label}</span>
            {#if spec.kind === 'bool'}
              <label class="check">
                <input
                  type="checkbox"
                  checked={v === true}
                  onchange={(e) => setProp(spec, (e.currentTarget as HTMLInputElement).checked)}
                />
                <span>{v ? 'Yes' : 'No'}</span>
              </label>
            {:else if spec.kind === 'choice' && spec.choices}
              <select
                aria-label={spec.label}
                value={String(v)}
                onchange={(e) => {
                  const raw = (e.currentTarget as HTMLSelectElement).value;
                  const hit = spec.choices?.find((c) => String(c.value) === raw);
                  if (hit) setProp(spec, hit.value);
                }}
              >
                {#each spec.choices as c (c.value)}
                  <option value={String(c.value)}>{c.label}</option>
                {/each}
              </select>
            {:else if spec.unit === '%'}
              <div class="slider">
                <input
                  type="range"
                  min="0"
                  max="100"
                  aria-label={spec.label}
                  value={Math.round(Number(v) * 100)}
                  oninput={(e) => setProp(spec, Number((e.currentTarget as HTMLInputElement).value) / 100)}
                />
                <span class="mono">{Math.round(Number(v) * 100)} %</span>
              </div>
            {:else}
              <NumberField
                value={Number(v)}
                label={spec.label}
                unit={spec.unit}
                min={spec.min}
                max={spec.max}
                series={spec.series}
                integer={spec.unit === 'holes'}
                onchange={(x) => setProp(spec, x)}
              />
            {/if}
            {#if spec.hint}<small class="muted">{spec.hint}</small>{/if}
          </div>
        {/each}
      </section>
    {/if}

    {#if legInfo.length}
      <section>
        <h3>Legs</h3>
        <ul class="legs">
          {#each legInfo as l (l.name)}
            <li class:loose={l.loose}>
              <b>{l.name}</b>
              <span>{l.where}{l.others.length ? `, joined to ${l.others.join(', ')}` : ''}.</span>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <div class="actions">
      <button class="btn btn-sm" onclick={() => ctl.rotateSelection(1)}>
        <Icon name="rotate" size={16} /> Turn
      </button>
      <button class="btn btn-sm" onclick={() => ctl.duplicate()}>
        <Icon name="copy" size={16} /> Duplicate
      </button>
      <button class="btn btn-sm btn-danger" onclick={() => ctl.deleteSelection()}>
        <Icon name="trash" size={16} /> Delete
      </button>
    </div>
  {:else if wire}
    <header class="head plain">
      <Icon name="wire" size={24} />
      <div class="title"><span class="type">Jumper wire</span></div>
    </header>
    <p class="blurb">
      From {describePoint(doc.scene, wire.a[0], wire.a[1])} to {describePoint(
        doc.scene,
        wire.b[0],
        wire.b[1],
      )}. A wire only connects at its two ends.
    </p>
    <section>
      <h3>Colour</h3>
      <div class="swatches" role="radiogroup" aria-label="Wire colour">
        {#each WIRE_COLORS as c (c.slot)}
          <button
            class="swatch"
            role="radio"
            aria-checked={wire.color === c.slot}
            aria-label={c.name}
            title={c.name}
            style:background="var(--c{c.slot})"
            onclick={() => setWireColor(c.slot)}
          ></button>
        {/each}
      </div>
      <p class="small muted">
        Colour means nothing to the electrons, but red for + and blue or black for − keeps a circuit readable.
      </p>
    </section>
    <div class="actions">
      <button class="btn btn-sm" disabled={!wire.path?.length} onclick={straighten}>Straighten</button>
      <button class="btn btn-sm btn-danger" onclick={() => ctl.deleteSelection()}>
        <Icon name="trash" size={16} /> Delete
      </button>
    </div>
  {:else if note}
    <header class="head plain">
      <Icon name="note" size={24} />
      <div class="title"><span class="type">Note</span></div>
    </header>
    <label class="field">
      <span>Text</span>
      <textarea
        rows="5"
        value={note.text}
        oninput={(e) =>
          setNote({ text: (e.currentTarget as HTMLTextAreaElement).value.slice(0, 400) }, 'Edit note')}
      ></textarea>
    </label>
    <section>
      <h3>Colour</h3>
      <div class="swatches" role="radiogroup" aria-label="Note colour">
        {#each NOTE_COLORS as c (c)}
          <button
            class="swatch"
            role="radio"
            aria-checked={note.color === c}
            aria-label="Colour {c}"
            style:background="var(--c{c})"
            onclick={() => setNote({ color: c }, 'Recolour note')}
          ></button>
        {/each}
      </div>
    </section>
    <div class="actions">
      <button class="btn btn-sm btn-danger" onclick={() => ctl.deleteSelection()}>
        <Icon name="trash" size={16} /> Delete
      </button>
    </div>
  {:else if count > 1}
    <header class="head plain">
      <Icon name="select" size={24} />
      <div class="title"><span class="type">{count} things selected</span></div>
    </header>
    <p class="blurb">Drag any of them to move them together, or use the arrow keys.</p>
    <div class="actions">
      <button class="btn btn-sm" onclick={() => ctl.rotateSelection(1)}>
        <Icon name="rotate" size={16} /> Turn
      </button>
      <button class="btn btn-sm" onclick={() => ctl.duplicate()}>
        <Icon name="copy" size={16} /> Duplicate
      </button>
      <button class="btn btn-sm btn-danger" onclick={() => ctl.deleteSelection()}>
        <Icon name="trash" size={16} /> Delete
      </button>
    </div>
  {:else}
    <label class="field">
      <span>Circuit name</span>
      <input
        type="text"
        value={doc.circuit.name}
        maxlength="80"
        onchange={(e) => rename((e.currentTarget as HTMLInputElement).value)}
      />
    </label>
    <p class="small muted">
      {doc.circuit.parts.length} parts · {doc.circuit.wires.length} wires · {doc.circuit.notes.length} notes
    </p>
    <section class="tips">
      <h3>How the bench works</h3>
      <ul>
        <li>
          Each short column of five holes (<b>a–e</b>, <b>f–j</b>) is one metal strip underneath.
          {finger.current ? 'Hold a part over them' : 'Hover a hole'} to see its strip light up.
        </li>
        <li>
          The long rails along the edges carry <b class="plus">+</b> and <b class="minus">−</b> from end to end.
        </li>
        {#if finger.current}
          <li>Drag from a hole or a loose leg to run a wire, or tap where it begins and where it ends.</li>
          <li>Tap a part or a wire twice to change, turn or delete it here.</li>
          <li>Two fingers move and enlarge the bench.</li>
        {:else}
          <li>Drag from a hole or a loose leg to run a wire. Click the mat on the way to add bends.</li>
          <li>Select something and press <kbd>R</kbd> to turn it, <kbd>Delete</kbd> to remove it.</li>
          <li>Double-click a part to change it here.</li>
        {/if}
      </ul>
    </section>
  {/if}
</aside>

<style>
  .inspector {
    height: 100%;
    padding: 10px 12px 16px;
    background: var(--ui-panel);
    border-left: 2px solid var(--c0);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .head {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .head.plain {
    color: var(--ui-accent);
  }
  .pic {
    flex: none;
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    background: var(--c0);
    border: 2px solid var(--ui-panel-hi);
  }
  .title {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 2px;
  }
  .name {
    width: 100%;
    font-family: var(--font-head);
    font-size: 13px;
    padding: 4px;
  }
  .type {
    color: var(--ui-text);
    font-size: 17px;
  }
  .value {
    color: var(--ui-accent);
  }
  .blurb {
    margin: 0;
    color: var(--ui-text-dim);
    font-size: 16px;
  }
  .look[aria-pressed='true'] {
    --btn-bg: var(--ui-accent);
    --btn-fg: var(--c0);
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  h3 {
    margin: 4px 0 0;
    font-size: 9px;
    color: var(--ui-accent);
    text-transform: uppercase;
  }
  .small {
    font-size: 15px;
    margin: 0;
  }
  .field small {
    font-size: 14px;
  }
  .check {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .slider {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .slider input {
    flex: 1;
  }
  .bands {
    display: flex;
    gap: 3px;
    padding: 6px 10px;
    background: var(--c4);
    border: 2px solid var(--c0);
    width: max-content;
  }
  .band {
    width: 10px;
    height: 26px;
    border: 1px solid rgb(0 0 0 / 0.35);
  }
  .bands .band:last-child {
    margin-left: 10px;
  }
  .legs {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 15px;
  }
  .legs b {
    display: block;
    color: var(--ui-text);
    font-weight: 400;
  }
  .legs span {
    color: var(--ui-text-dim);
  }
  .legs .loose span {
    color: var(--ui-warn);
  }
  .more,
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .more :global(a) {
    text-decoration: none;
  }
  .actions {
    margin-top: 4px;
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .swatch {
    width: 28px;
    height: 28px;
    border: 2px solid var(--c0);
    cursor: pointer;
    padding: 0;
  }
  .swatch[aria-checked='true'] {
    outline: 3px solid var(--ui-focus);
    outline-offset: 1px;
  }
  .tips ul {
    margin: 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 15px;
    color: var(--ui-text-dim);
  }
  .plus {
    color: var(--sig-plus);
  }
  .minus {
    color: var(--sig-minus);
  }
  textarea {
    resize: vertical;
    font-size: 18px;
    line-height: 1.2;
  }
</style>
