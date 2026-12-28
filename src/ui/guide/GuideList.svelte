<script lang="ts">
  /** All pages of the Field Guide, or those that a search finds. */
  import type { IconName } from '../../assets/icons';
  import { GUIDE_GROUPS, searchGuide, type GuideEntry } from '../../content/guide';
  import { tidy } from '../../content/rich';
  import GuideLink from '../components/GuideLink.svelte';
  import Icon from '../components/Icon.svelte';
  import { router } from '../router.svelte';
  import { partPreview } from '../sandbox/preview';

  interface Props {
    query: string;
    /** The page that is open. */
    current?: string;
    /** With a line about each: for the start page, not for the list beside a page. */
    cards?: boolean;
  }
  let { query = $bindable(), current, cards = false }: Props = $props();

  const hits = $derived(query.trim() ? searchGuide(query) : null);
</script>

{#snippet list(entries: GuideEntry[])}
  <ul class:cards>
    {#each entries as e (e.id)}
      <li class:here={e.id === current}>
        <GuideLink id={e.id}>
          <span class="pic">
            {#if e.part}
              <canvas use:partPreview={{ type: e.part, box: cards ? 40 : 22 }} aria-hidden="true"></canvas>
            {:else}
              <Icon name={e.icon as IconName} size={cards ? 24 : 16} />
            {/if}
          </span>
          <span class="text">
            <span class="name">{e.title}</span>
            {#if cards}<span class="blurb">{tidy(e.summary)}</span>{/if}
          </span>
        </GuideLink>
      </li>
    {/each}
  </ul>
{/snippet}

<div class="guide-list" class:cards>
  <label class="search">
    <Icon name="search" size={16} />
    <input
      type="search"
      placeholder="Search the guide…"
      aria-label="Search the guide"
      bind:value={query}
      onkeydown={(e) => {
        if (e.key === 'Enter' && hits?.[0]) router.to('guide', [hits[0].id]);
      }}
    />
  </label>
  {#if hits}
    <p class="muted" role="status">
      {hits.length ? `${hits.length} ${hits.length === 1 ? 'page' : 'pages'}` : `Nothing about “${query}”.`}
    </p>
    {@render list(hits)}
  {:else}
    {#each GUIDE_GROUPS as g (g.id)}
      <section aria-labelledby="group-{g.id}">
        <h3 id="group-{g.id}">{g.title}</h3>
        {#if cards && g.blurb}<p class="muted">{g.blurb}</p>{/if}
        {@render list(g.entries)}
      </section>
    {/each}
  {/if}
</div>

<style>
  .guide-list {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .guide-list.cards {
    gap: 24px;
  }
  .search {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--ui-text-dim);
  }
  .search input {
    flex: 1;
    min-width: 0;
    max-width: 420px;
  }
  h3 {
    margin: 0 0 6px;
    font-size: 10px;
    color: var(--ui-accent);
  }
  .cards h3 {
    font-size: 14px;
  }
  p {
    margin: 0 0 8px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }
  ul.cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(250px, 100%), 1fr));
    gap: 10px;
  }
  li {
    display: flex;
  }
  li > :global(a) {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 3px 8px;
    color: var(--ui-text);
    font-size: 17px;
    line-height: 1.15;
    text-decoration: none;
    border-left: 4px solid transparent;
  }
  li > :global(a:hover) {
    background: var(--ui-panel-hi);
  }
  .here > :global(a) {
    background: var(--ui-panel);
    border-left-color: var(--ui-accent);
    color: var(--ui-accent);
  }
  .cards li > :global(a) {
    gap: 12px;
    padding: 8px 12px 8px 8px;
    background: var(--ui-panel);
    border: 2px solid var(--ui-panel-hi);
  }
  .cards li > :global(a:hover),
  .cards li > :global(a:focus-visible) {
    border-color: var(--ui-accent);
    background: var(--ui-panel-hi);
  }
  .pic {
    flex: none;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    color: var(--ui-accent);
  }
  .cards .pic {
    width: 48px;
    height: 48px;
  }
  .text {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .cards .name {
    font-size: 18px;
  }
  .blurb {
    color: var(--ui-text-dim);
    font-size: 15px;
    line-height: 1.25;
  }
</style>
