<script lang="ts">
  /**
   * The card beside the bench. For a ready-made circuit: what to try with it, and what is behind it.
   * For a challenge: the task.
   */
  import { findChallenge } from '../../content/challenges';
  import { findEntry } from '../../content/guide';
  import { tidy } from '../../content/rich';
  import { findScenario } from '../../content/scenarios';
  import { sfx } from '../../audio/sfx';
  import GuideLink from '../components/GuideLink.svelte';
  import Icon from '../components/Icon.svelte';
  import Level from '../components/Level.svelte';
  import RichText from '../components/RichText.svelte';
  import { href } from '../route';
  import { lesson } from '../state/lesson.svelte';
  import ChallengeTask from './ChallengeTask.svelte';

  interface Props {
    /** Above the bench on a small screen, not beside it. */
    strip?: boolean;
    /** Load the circuit as it was at first. */
    onrestart: () => void;
    /** Put one way to solve the challenge on the bench. */
    onshow: () => void;
  }
  let { strip = false, onrestart, onshow }: Props = $props();

  const scenario = $derived(
    lesson.current?.kind === 'scenario' ? findScenario(lesson.current.id) : undefined,
  );
  const challenge = $derived(
    lesson.current?.kind === 'challenge' ? findChallenge(lesson.current.id) : undefined,
  );
  const read = $derived((scenario?.guide ?? []).flatMap((id) => findEntry(id) ?? []));

  function hide(): void {
    lesson.open = false;
    sfx.play('click');
  }
</script>

{#snippet top(icon: 'layers' | 'flag', kind: string, what: string, level?: 1 | 2 | 3)}
  <header>
    <Icon name={icon} size={16} />
    <span class="kind">{kind}</span>
    {#if level}<Level {level} />{/if}
    <button
      class="btn btn-ghost btn-icon btn-sm"
      aria-label="Hide the {what}"
      title="Hide (a button on the bench brings it back)"
      onclick={hide}
    >
      <Icon name="minus" size={16} />
    </button>
  </header>
{/snippet}

{#if challenge}
  <section class="lesson task" class:strip aria-label="Challenge">
    {@render top('flag', 'Challenge', 'challenge', challenge.level)}
    {#key challenge.id}
      <ChallengeTask {challenge} {onrestart} {onshow} />
    {/key}
  </section>
{:else if scenario}
  <section class="lesson" class:strip aria-label="Things to try">
    {@render top('layers', 'Ready-made circuit', 'things to try')}
    <!-- (A new circuit starts at the top again.) -->
    {#key scenario.id}
      <div class="body scroll">
        <h2>{scenario.title}</h2>
        <p class="muted">{tidy(scenario.blurb)}</p>
        <ol>
          {#each scenario.try as step (step)}
            <li><span><RichText text={step} inline /></span></li>
          {/each}
        </ol>
        <details>
          <summary>What is going on</summary>
          <RichText text={scenario.why} />
        </details>
        {#if read.length}
          <p class="read">
            <span class="muted">Read about</span>
            {#each read as entry (entry.id)}
              <GuideLink class="btn btn-sm" id={entry.id}>{entry.title}</GuideLink>
            {/each}
          </p>
        {/if}
        <div class="row">
          <button class="btn btn-sm" title="Load the circuit as it was at first" onclick={onrestart}>
            <Icon name="reset" size={16} /> Start again
          </button>
          <a class="btn btn-sm" href={href('scenarios')}><Icon name="layers" size={16} /> More circuits</a>
        </div>
      </div>
    {/key}
  </section>
{/if}

<style>
  .lesson {
    flex: 1 1 50%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--ui-panel);
    border-right: 2px solid var(--c0);
  }
  /* The drawer below it can do with a little less. */
  .task {
    flex-basis: 58%;
  }
  /* Above the bench, which needs its room. */
  .strip {
    flex: none;
    max-height: 38%;
    border-right: 0;
    border-bottom: 2px solid var(--c0);
  }
  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 4px 4px 12px;
    background: var(--ui-panel-hi);
    border-bottom: 2px solid var(--c0);
    color: var(--ui-accent);
    font-size: 15px;
  }
  .kind {
    flex: 1;
  }
  .body {
    min-height: 0;
    padding: 12px;
    font-size: 17px;
    line-height: 1.3;
  }
  h2 {
    margin: 0 0 6px;
    font-size: 12px;
    line-height: 1.6;
    color: var(--ui-text);
  }
  .body > p {
    margin: 0 0 12px;
  }
  ol {
    list-style: none;
    counter-reset: step;
    margin: 0 0 12px;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  li {
    counter-increment: step;
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }
  li::before {
    content: counter(step);
    flex: none;
    width: 20px;
    background: var(--c0);
    color: var(--ui-accent);
    font-family: var(--font-mono);
    font-size: 19px;
    line-height: 21px;
    text-align: center;
  }
  details {
    margin: 0 0 12px;
    padding: 6px 10px;
    background: var(--c0);
  }
  details[open] {
    padding-bottom: 10px;
  }
  summary {
    cursor: pointer;
    color: var(--ui-accent-2);
  }
  details[open] summary {
    margin-bottom: 6px;
  }
  .read,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .body :global(a.btn) {
    text-decoration: none;
  }
</style>
