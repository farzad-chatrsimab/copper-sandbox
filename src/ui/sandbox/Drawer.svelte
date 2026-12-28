<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { sfx } from '../../audio/sfx';
  import { CATEGORIES, PART_DEFS, PART_TYPES, type Category } from '../../engine';
  import type { BenchController } from '../bench/controller.svelte';
  import Icon from '../components/Icon.svelte';
  import { partPreview } from './preview';

  interface Props {
    controller: BenchController;
    /** A part was picked (narrow screens close the drawer). `held`: the pointer still holds it. */
    onpick?: (held: boolean) => void;
    /** The pointer let go of it. */
    onrelease?: () => void;
  }
  let { controller: ctl, onpick, onrelease }: Props = $props();

  const finger = new MediaQuery('pointer: coarse');

  interface Card {
    type: string;
    name: string;
    blurb: string;
    category: Category;
    words: string;
  }

  const cards: Card[] = PART_TYPES.map((t) => PART_DEFS[t]!)
    .filter((d) => !d.hidden)
    .map((d) => ({
      type: d.type,
      name: d.name,
      blurb: d.blurb,
      category: d.category,
      words: `${d.name} ${d.type} ${d.blurb} ${d.prefix}`.toLowerCase(),
    }));

  let query = $state('');
  let open = $state<Record<string, boolean>>(Object.fromEntries(CATEGORIES.map((c) => [c.id, true])));

  const filtered = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cards;
    const terms = q.split(/\s+/);
    return cards.filter((c) => terms.every((t) => c.words.includes(t)));
  });

  const sections = $derived(
    CATEGORIES.map((s) => ({ ...s, cards: filtered.filter((c) => c.category === s.id) })).filter(
      (s) => s.cards.length,
    ),
  );

  /** The card under the pointer. Its part is `out` once it goes where the pointer goes. */
  let held: { id: number; x: number; card: Card; out: boolean } | null = null;
  /** The click at the end of this has nothing left to do. */
  let taken = false;
  /** So far sideways, and a finger pulls a part out. Up and down, it scrolls the list (CSS pixels). */
  const SIDEWAYS = 10;

  function down(e: PointerEvent, card: Card): void {
    if (e.button !== 0) return;
    held = { id: e.pointerId, x: e.clientX, card, out: false };
    taken = false;
    ctl.touch = e.pointerType === 'touch';
    if (!ctl.touch) take(e);
  }

  function take(e: PointerEvent): void {
    if (!held) return;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Already released: the part still waits for a click on the bench.
    }
    held.out = taken = true;
    ctl.beginPlace(held.card.type, {}, true);
    sfx.play('select');
    onpick?.(true);
  }

  function move(e: PointerEvent): void {
    if (held?.id !== e.pointerId) return;
    if (!held.out && Math.abs(e.clientX - held.x) >= SIDEWAYS) take(e);
    if (held.out) ctl.placeMove(e);
  }

  function up(e: PointerEvent): void {
    if (held?.id !== e.pointerId) return;
    if (held.out) ctl.placeUp(e);
    letGo();
  }

  /** The browser needs the finger for something else: to scroll the list. */
  function lost(): void {
    if (held?.out) ctl.cancel();
    letGo();
  }

  function letGo(): void {
    if (held?.out) onrelease?.();
    held = null;
  }

  function click(e: MouseEvent, card: Card): void {
    // Enter or Space: there is no pointer, so it goes to the middle of the view.
    if (e.detail === 0) ctl.placeAtCenter(card.type);
    else if (taken) return;
    else {
      // A tap. The next one, on the bench, says where it goes.
      ctl.beginPlace(card.type);
      sfx.play('select');
    }
    onpick?.(false);
  }

  function searchKey(e: KeyboardEvent): void {
    if (e.key === 'Enter' && filtered.length) {
      ctl.placeAtCenter(filtered[0]!.type);
      onpick?.(false);
    } else if (e.key === 'Escape') {
      query = '';
    }
  }
</script>

<aside class="drawer" aria-label="Parts drawer">
  <div class="search">
    <Icon name="search" size={16} />
    <input
      type="search"
      placeholder="Find a part…"
      aria-label="Find a part"
      bind:value={query}
      onkeydown={searchKey}
    />
  </div>
  <div class="list scroll">
    {#each sections as section (section.id)}
      <section>
        <button
          class="head"
          aria-expanded={open[section.id] || !!query}
          onclick={() => (open[section.id] = !open[section.id])}
        >
          <Icon name={open[section.id] || query ? 'chevronDown' : 'chevronRight'} size={16} />
          <span>{section.name}</span>
          <span class="count">{section.cards.length}</span>
        </button>
        {#if open[section.id] || query}
          <ul>
            {#each section.cards as card (card.type)}
              <li>
                <button
                  class="card"
                  title={card.blurb}
                  aria-label="{card.name}: {card.blurb}"
                  onpointerdown={(e) => down(e, card)}
                  onpointermove={move}
                  onpointerup={up}
                  onpointercancel={lost}
                  onclick={(e) => click(e, card)}
                >
                  <span class="pic">
                    <canvas use:partPreview={{ type: card.type, box: 44 }}></canvas>
                  </span>
                  <span class="name">{card.name}</span>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {:else}
      <p class="none muted">No part matches “{query}”.</p>
    {/each}
  </div>
  <p class="foot muted">
    {finger.current
      ? 'Tap a part, then tap the bench. Or pull it out sideways.'
      : 'Drag a part onto the bench, or click it and then click the bench.'}
  </p>
</aside>

<style>
  .drawer {
    flex: 1 1 50%;
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--ui-panel);
    border-right: 2px solid var(--c0);
  }
  .search {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px;
    border-bottom: 2px solid var(--c0);
    color: var(--ui-text-dim);
  }
  .search input {
    flex: 1;
    min-width: 0;
    font-size: 19px;
  }
  .list {
    flex: 1;
    min-height: 0;
    padding: 4px 6px 12px;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 8px 4px 6px;
    background: none;
    border: 0;
    color: var(--ui-accent);
    font-family: var(--font-head);
    font-size: 9px;
    line-height: 1.6;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    cursor: pointer;
    text-align: left;
  }
  .head .count {
    margin-left: auto;
    color: var(--ui-text-dim);
    font-family: var(--font-mono);
    font-size: 16px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    gap: 6px;
  }
  .card {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    width: 100%;
    min-height: 84px;
    padding: 6px 4px;
    background: var(--c0);
    border: 2px solid var(--ui-panel-hi);
    color: var(--ui-text);
    cursor: grab;
    touch-action: pan-y;
    user-select: none;
    -webkit-touch-callout: none;
    font-family: var(--font-body);
  }
  .card:hover,
  .card:focus-visible {
    border-color: var(--ui-accent);
    background: var(--ui-panel-hi);
  }
  .card:active {
    cursor: grabbing;
  }
  .pic {
    flex: 1;
    display: grid;
    place-items: center;
    pointer-events: none;
  }
  .name {
    font-size: 15px;
    line-height: 1.05;
    text-align: center;
    pointer-events: none;
  }
  .none {
    padding: 12px 6px;
  }
  .foot {
    margin: 0;
    padding: 6px 10px 8px;
    font-size: 14px;
    border-top: 2px solid var(--c0);
  }
</style>
