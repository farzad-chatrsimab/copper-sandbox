<script lang="ts">
  /** All the challenges, and which of them are solved. */
  import { tick } from 'svelte';
  import { sfx } from '../../audio/sfx';
  import { CHALLENGE_GROUPS, CHALLENGES, type Challenge } from '../../content/challenges';
  import { tidy } from '../../content/rich';
  import Icon from '../components/Icon.svelte';
  import Level from '../components/Level.svelte';
  import PageShell from '../components/PageShell.svelte';
  import { href } from '../route';
  import { router } from '../router.svelte';
  import { progress } from '../state/progress.svelte';

  const solved = (list: Challenge[]): number => list.filter((c) => c.id in progress.data.solved).length;

  // #/challenges/yes-and-no goes to a topic.
  $effect(() => {
    const topic = router.route.params[0];
    if (topic) void tick().then(() => document.getElementById(`topic-${topic}`)?.scrollIntoView());
  });
</script>

<PageShell
  title="Challenges"
  subtitle="Optional puzzles, just for fun and in any order. Your own bench is kept."
>
  <p class="intro">
    Each one gives you a bench with something missing. Build whatever you like, and ask whether it works: the
    judge turns the knobs and looks at what your circuit does, not at how it does it.
    {#if solved(CHALLENGES)}
      <span class="count">
        You have solved {solved(CHALLENGES)} of {CHALLENGES.length}{solved(CHALLENGES) === CHALLENGES.length
          ? '. All of them!'
          : '.'}
      </span>
    {/if}
  </p>
  <nav class="topics" aria-label="Topics">
    {#each CHALLENGE_GROUPS as g (g.id)}
      <a class="btn btn-sm" href={href('challenges', [g.id])}>{g.title}</a>
    {/each}
  </nav>
  {#each CHALLENGE_GROUPS as g (g.id)}
    <section id="topic-{g.id}" aria-labelledby="title-{g.id}">
      <h2 id="title-{g.id}">{g.title}</h2>
      <p class="muted">{g.blurb}</p>
      <ul>
        {#each g.challenges as c (c.id)}
          {@const best = progress.data.solved[c.id]}
          <li>
            <a
              class="card"
              class:solved={best !== undefined}
              href={href('sandbox', [], { challenge: c.id })}
              onmouseenter={() => sfx.play('hover')}
              onclick={() => sfx.play('select')}
            >
              <span class="box" aria-hidden="true">
                {#if best !== undefined}<Icon name="check" size={24} />{/if}
              </span>
              <span class="text">
                <span class="top"><span class="name">{c.title}</span><Level level={c.level} /></span>
                <span class="blurb">{tidy(c.blurb)}</span>
                {#if best !== undefined}
                  <span class="best">Solved with {best === 1 ? '1 part' : `${best} parts`}</span>
                {/if}
              </span>
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</PageShell>

<style>
  .intro {
    max-width: 70ch;
  }
  .count {
    color: var(--ui-ok);
  }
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
  .card {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 12px;
    padding: 12px;
    text-decoration: none;
    color: var(--ui-text);
    background: var(--ui-panel);
    border: 2px solid var(--ui-panel-hi);
    box-shadow: 4px 4px 0 0 var(--c0);
  }
  .card:hover,
  .card:focus-visible {
    background: var(--ui-panel-hi);
    border-color: var(--ui-accent);
    transform: translate(-2px, -2px);
    box-shadow: 6px 6px 0 0 var(--c0);
  }
  .box {
    flex: none;
    width: 32px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--c0);
    border: 2px solid var(--ui-border);
    color: var(--ui-ok);
  }
  .solved .box {
    border-color: var(--ui-ok);
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .name {
    font-size: 19px;
    line-height: 1.15;
  }
  .blurb {
    color: var(--ui-text-dim);
    font-size: 16px;
    line-height: 1.3;
  }
  .best {
    color: var(--ui-ok);
    font-size: 15px;
  }
</style>
