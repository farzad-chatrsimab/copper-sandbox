<script lang="ts">
  /** The gallery of ready-made circuits. */
  import { tick } from 'svelte';
  import { SCENARIO_GROUPS } from '../../content/scenarios';
  import PageShell from '../components/PageShell.svelte';
  import ScenarioCard from '../components/ScenarioCard.svelte';
  import { href } from '../route';
  import { router } from '../router.svelte';

  // #/scenarios/time goes to a topic.
  $effect(() => {
    const topic = router.route.params[0];
    if (topic) void tick().then(() => document.getElementById(`topic-${topic}`)?.scrollIntoView());
  });
</script>

<PageShell
  title="Starter scenarios"
  subtitle="Ready-made circuits to play with and rebuild, in any order. Your own bench is kept."
>
  <nav class="topics" aria-label="Topics">
    {#each SCENARIO_GROUPS as g (g.id)}
      <a class="btn btn-sm" href={href('scenarios', [g.id])}>{g.title}</a>
    {/each}
  </nav>
  {#each SCENARIO_GROUPS as g (g.id)}
    <section id="topic-{g.id}" aria-labelledby="title-{g.id}">
      <h2 id="title-{g.id}">{g.title}</h2>
      <p class="muted">{g.blurb}</p>
      <ul>
        {#each g.scenarios as s (s.id)}
          <li>
            <ScenarioCard scenario={s} />
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</PageShell>

<style>
  .topics {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 24px;
  }
  .topics a {
    text-decoration: none;
  }
  section {
    margin-bottom: 32px;
    scroll-margin-top: 12px;
  }
  h2 {
    margin: 0 0 4px;
    color: var(--ui-accent);
    font-size: 14px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
    gap: 16px;
  }
  li {
    display: flex;
  }
</style>
