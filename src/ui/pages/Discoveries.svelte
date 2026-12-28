<script lang="ts">
  /** What there is to discover: a hint for each of them, and the story behind those that were found. */
  import { findEntry } from '../../content/guide';
  import { DISCOVERIES, DISCOVERY_GROUPS, type Discovery } from '../../content/story';
  import Icon from '../components/Icon.svelte';
  import PageShell from '../components/PageShell.svelte';
  import RichText from '../components/RichText.svelte';
  import { href } from '../route';
  import { progress } from '../state/progress.svelte';
  import { discovered } from '../state/story.svelte';

  const count = $derived(discovered().length);
  const isFound = (d: Discovery): boolean => progress.data.found.includes(d.id);
</script>

<PageShell
  title="Discoveries"
  subtitle="Things that are worth seeing once. Build, break and try things out, and you will come across them."
>
  <p class="intro">
    Nobody has to find them, and nothing depends on them. The bench notices them by itself, whatever you
    build.
    {#if count}
      <span class="count">
        You have found {count} of {DISCOVERIES.length}{count === DISCOVERIES.length ? '. All of them!' : '.'}
      </span>
    {/if}
  </p>
  {#each DISCOVERY_GROUPS as g (g.id)}
    <section aria-labelledby="title-{g.id}">
      <h2 id="title-{g.id}">
        {g.title}
        <span class="of mono">{g.discoveries.filter(isFound).length}/{g.discoveries.length}</span>
      </h2>
      <ul>
        {#each g.discoveries as d (d.id)}
          {@const found = isFound(d)}
          <li class:found>
            <span class="star" aria-hidden="true">
              <Icon name={found ? 'star' : 'starEmpty'} size={24} />
            </span>
            <div class="text">
              {#if found}
                <h3>{d.title}</h3>
                <p><RichText inline text={d.text} /></p>
                {#if d.guide.length}
                  <p class="more">
                    More about it:
                    {#each d.guide as id, i (id)}{i ? ', ' : ''}<a href={href('guide', [id])}>
                        {findEntry(id)?.title}
                      </a>{/each}
                  </p>
                {/if}
              {:else}
                <h3 class="sr-only">Not found yet</h3>
                <p><RichText inline text={d.hint} /></p>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</PageShell>

<style>
  .intro {
    max-width: 70ch;
    margin-bottom: 24px;
  }
  .count {
    color: var(--ui-ok);
  }
  section {
    margin-bottom: 32px;
  }
  h2 {
    display: flex;
    align-items: baseline;
    gap: 12px;
    margin: 0 0 12px;
    color: var(--ui-accent);
    font-size: 14px;
  }
  .of {
    color: var(--ui-text-dim);
    font-size: 18px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
    gap: 12px;
  }
  li {
    display: flex;
    gap: 12px;
    padding: 12px;
    background: var(--c0);
    border: 2px dashed var(--ui-border);
    color: var(--ui-text-dim);
  }
  .found {
    background: var(--ui-panel);
    border: 2px solid var(--ui-accent);
    color: var(--ui-text);
    box-shadow: 4px 4px 0 0 var(--c0);
  }
  .star {
    flex: none;
    display: flex;
  }
  .found .star {
    color: var(--ui-accent);
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 17px;
    line-height: 1.3;
  }
  h3,
  p {
    margin: 0;
  }
  h3 {
    font-family: var(--font-head);
    font-size: 11px;
    line-height: 1.6;
  }
  .more {
    margin-top: auto;
    color: var(--ui-text-dim);
    font-size: 16px;
  }
</style>
