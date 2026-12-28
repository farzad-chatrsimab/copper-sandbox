<script lang="ts">
  /** The Field Guide: all of its pages at `#/guide`, one of them at `#/guide/led`. */
  import { untrack } from 'svelte';
  import { findEntry, GUIDE } from '../../content/guide';
  import GuideLink from '../components/GuideLink.svelte';
  import Icon from '../components/Icon.svelte';
  import PageShell from '../components/PageShell.svelte';
  import EntryView from '../guide/EntryView.svelte';
  import GuideList from '../guide/GuideList.svelte';
  import { href } from '../route';
  import { router } from '../router.svelte';

  const id = $derived(router.route.params[0]);
  const entry = $derived(findEntry(id));
  let query = $state('');

  /** One after the other they make a first lesson. */
  const PATH = ['circuit', 'voltage', 'current', 'ohms-law', 'breadboard', 'led'];

  // Whoever comes back to the list finds it where they left it.
  let list = $state<HTMLElement>();
  let left = 0;
  const scroller = (): Element | null | undefined => list?.closest('.scroll');
  $effect.pre(() => {
    if (entry) left = untrack(scroller)?.scrollTop ?? left;
  });
  $effect(() => {
    if (!entry) scroller()?.scrollTo(0, left);
  });
</script>

<PageShell
  title="Field Guide"
  subtitle="Every part, and every idea behind it. You don't have to read any of it."
>
  <div class="guide" class:open={entry}>
    {#if entry}
      <div class="aside scroll"><GuideList bind:query current={entry.id} /></div>
      <div>
        <a class="all" href={href('guide')}><Icon name="back" size={16} /> All pages</a>
        <EntryView {entry} />
      </div>
    {:else}
      <div bind:this={list}>
        {#if id}
          <p>There is no page called “{id}”. But here are all the others.</p>
        {/if}
        {#if !query.trim()}
          <nav class="path" aria-label="Where to begin">
            <h2>New to all this?</h2>
            <p>Read these six, in this order. After that you can build things.</p>
            <ol>
              {#each PATH as step (step)}
                <li><GuideLink class="btn" id={step}>{findEntry(step)!.title}</GuideLink></li>
              {/each}
            </ol>
          </nav>
        {/if}
        <GuideList bind:query cards />
        <p class="muted count">{GUIDE.length} pages</p>
      </div>
    {/if}
  </div>
</PageShell>

<style>
  .guide.open {
    display: grid;
    grid-template-columns: 230px minmax(0, 1fr);
    gap: 32px;
    align-items: start;
  }
  .aside {
    position: sticky;
    top: 0;
    max-height: calc(100dvh - 140px);
    padding: 6px;
  }
  .all {
    display: none;
  }
  .path {
    margin-bottom: 28px;
    padding: 14px 16px 16px;
    background: var(--ui-panel);
    border: 2px solid var(--ui-panel-hi);
  }
  .path h2 {
    margin: 0 0 4px;
    font-size: 14px;
    color: var(--ui-accent);
  }
  .path p {
    margin: 0 0 10px;
  }
  ol {
    list-style: none;
    counter-reset: step;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  li {
    counter-increment: step;
  }
  li > :global(a) {
    text-decoration: none;
  }
  li > :global(a)::before {
    content: counter(step);
    color: var(--ui-accent);
    font-family: var(--font-mono);
    font-size: 19px;
  }
  .count {
    margin: 24px 0 0;
  }
  @media (max-width: 860px) {
    .guide.open {
      display: block;
    }
    .aside {
      display: none;
    }
    .all {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 14px;
    }
  }
</style>
