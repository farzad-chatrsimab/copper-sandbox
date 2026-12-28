<script lang="ts">
  import { sfx } from '../../audio/sfx';
  import { CATEGORIES, PART_DEFS, PART_TYPES, type Category } from '../../engine';
  import type { BenchController } from '../bench/controller.svelte';
  import Icon from '../components/Icon.svelte';
  import { partPreview } from './preview';

  interface Props {
    controller: BenchController;
    /** Called when a part was picked (narrow screens close the drawer). */
    onpick?: () => void;
  }
  let { controller: ctl, onpick }: Props = $props();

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

  let dragging: { id: number } | null = null;

  function down(e: PointerEvent, card: Card): void {
    if (e.button !== 0) return;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Already released: the card still places on click.
    }
    dragging = { id: e.pointerId };
    ctl.beginPlace(card.type, {}, true);
    sfx.play('select');
    onpick?.();
  }

  function move(e: PointerEvent): void {
    if (dragging?.id === e.pointerId) ctl.placeMove(e);
  }

  function up(e: PointerEvent): void {
    if (dragging?.id !== e.pointerId) return;
    dragging = null;
    ctl.placeUp(e);
  }

  function click(e: MouseEvent, card: Card): void {
    // Keyboard activation (Enter/Space) has no pointer: put it in the middle of the view.
    if (e.detail !== 0) return;
    ctl.placeAtCenter(card.type);
    onpick?.();
  }

  function searchKey(e: KeyboardEvent): void {
    if (e.key === 'Enter' && filtered.length) {
      ctl.placeAtCenter(filtered[0]!.type);
      onpick?.();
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
                  onpointercancel={() => (dragging = null)}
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
  <p class="foot muted">Drag a part onto the bench, or click it and then click the bench.</p>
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
    touch-action: none;
    user-select: none;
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
