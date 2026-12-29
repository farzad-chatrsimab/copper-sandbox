<script lang="ts">
  /** A page of the Field Guide. */
  import { tick } from 'svelte';
  import type { IconName } from '../../assets/icons';
  import { circuitsFor, findEntry, type GuideEntry } from '../../content/guide';
  import { tidy } from '../../content/rich';
  import GuideLink from '../components/GuideLink.svelte';
  import Icon from '../components/Icon.svelte';
  import RichText from '../components/RichText.svelte';
  import ScenarioCard from '../components/ScenarioCard.svelte';
  import { keepUnits } from '../describe';
  import { partPreview } from '../sandbox/preview';
  import BandsChart from './BandsChart.svelte';
  import LiveFigure from './LiveFigure.svelte';
  import SymbolsChart from './SymbolsChart.svelte';

  interface Props {
    entry: GuideEntry;
  }
  let { entry }: Props = $props();

  let article: HTMLElement;
  let heading: HTMLElement;
  // Another page starts at its top, also for those who listen to it.
  $effect(() => {
    void entry.id;
    article.closest('.scroll')?.scrollTo(0, 0);
    // (A dialog has to be open before anything in it can have the focus.)
    void tick().then(() => heading?.focus({ preventScroll: true }));
  });

  const table = $derived(entry.table?.());
  const see = $derived((entry.see ?? []).flatMap((id) => findEntry(id) ?? []));
  const circuits = $derived(circuitsFor(entry));
</script>

<article bind:this={article} aria-labelledby="entry-{entry.id}">
  <header>
    <span class="pic">
      {#if entry.part}
        <canvas use:partPreview={{ type: entry.part, box: 72 }} aria-hidden="true"></canvas>
      {:else}
        <Icon name={entry.icon as IconName} size={48} />
      {/if}
    </span>
    <div>
      <h2 bind:this={heading} id="entry-{entry.id}" tabindex="-1">{entry.title}</h2>
      <p>{tidy(entry.summary)}</p>
    </div>
  </header>

  {#if entry.figure === 'bands'}
    <BandsChart />
  {:else if entry.figure === 'symbols'}
    <SymbolsChart />
  {:else if entry.figure}
    {#key entry.id}<LiveFigure demo={entry.figure} title={entry.title} />{/key}
  {/if}

  <RichText text={entry.body} />

  <section class="like">
    <h3>Think of it like this</h3>
    <RichText text={entry.analogy} />
  </section>

  <section>
    <h3>Under the hood</h3>
    <RichText text={entry.hood} />
  </section>

  {#if table}
    <div class="table scroll">
      <table>
        <thead>
          <tr>
            {#each table.head as h (h)}<th scope="col">{h}</th>{/each}
          </tr>
        </thead>
        <tbody>
          {#each table.rows as row, r (r)}
            <tr>
              {#each row as cell, c (c)}
                {#if c === 0}<th scope="row">{keepUnits(cell)}</th>{:else}<td>{keepUnits(cell)}</td>{/if}
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
      {#if table.note}<p class="muted">{table.note}</p>{/if}
    </div>
  {/if}

  {#if see.length}
    <nav class="see" aria-label="Goes well with it">
      <span class="muted">Goes well with</span>
      {#each see as e (e.id)}
        <GuideLink class="btn btn-sm" id={e.id}>{e.title}</GuideLink>
      {/each}
    </nav>
  {/if}

  {#if circuits.length}
    <section>
      <h3>Circuits to try it in</h3>
      <ul class="circuits">
        {#each circuits as s (s.id)}<li><ScenarioCard scenario={s} /></li>{/each}
      </ul>
    </section>
  {/if}
</article>

<style>
  article {
    display: flex;
    flex-direction: column;
    gap: 20px;
    max-width: 680px;
    font-size: 18px;
    line-height: 1.45;
  }
  header {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .pic {
    flex: none;
    display: grid;
    place-items: center;
    width: 84px;
    height: 84px;
    background: var(--ui-panel-hi);
    color: var(--ui-accent);
  }
  h2 {
    margin: 0 0 4px;
    font-size: 16px;
    color: var(--ui-accent);
  }
  /* (It takes the focus when a page opens, but there is nothing to do with it.) */
  h2:focus-visible {
    box-shadow: none !important;
  }
  header p {
    margin: 0;
    font-size: 19px;
    line-height: 1.3;
  }
  h3 {
    margin: 0 0 8px;
    font-size: 11px;
    color: var(--ui-accent);
  }
  .like {
    padding: 12px 16px;
    background: var(--ui-panel);
    border-left: 4px solid var(--ui-accent-2);
  }
  .like h3 {
    color: var(--ui-accent-2);
  }
  .table {
    overflow-x: auto;
  }
  table {
    border-collapse: collapse;
    font-size: 17px;
    line-height: 1.25;
  }
  th,
  td {
    padding: 5px 14px 5px 0;
    text-align: left;
    font-weight: 400;
    vertical-align: top;
    border-bottom: 2px solid var(--ui-panel-hi);
  }
  thead th {
    color: var(--ui-text-dim);
    font-size: 15px;
  }
  .table p {
    margin: 8px 0 0;
    font-size: 16px;
  }
  .see {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .see :global(a) {
    text-decoration: none;
  }
  .circuits {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(230px, 100%), 1fr));
    gap: 14px;
  }
  .circuits li {
    display: flex;
  }
  @media (max-width: 520px) {
    header {
      align-items: flex-start;
      gap: 12px;
    }
    .pic {
      width: 60px;
      height: 60px;
      overflow: hidden;
    }
  }
</style>
