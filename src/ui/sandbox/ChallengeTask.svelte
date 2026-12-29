<script lang="ts">
  /** The card of a challenge: what to do, whether it works, and as many hints as anybody wants. */
  import { tick } from 'svelte';
  import { sfx } from '../../audio/sfx';
  import { CHALLENGES, type Challenge } from '../../content/challenges';
  import { countParts, sameWay, ways } from '../../content/challenges/attempt';
  import { findEntry } from '../../content/guide';
  import { tidy } from '../../content/rich';
  import GuideLink from '../components/GuideLink.svelte';
  import Icon from '../components/Icon.svelte';
  import RichText from '../components/RichText.svelte';
  import { href } from '../route';
  import { doc } from '../state/doc.svelte';
  import { judge } from '../state/judge.svelte';
  import { progress } from '../state/progress.svelte';

  interface Props {
    challenge: Challenge;
    /** Clear the bench and begin again. */
    onrestart: () => void;
    /** Put one way to do it on the bench. */
    onshow: () => void;
  }
  let { challenge: c, onrestart, onshow }: Props = $props();

  const read = $derived(c.guide.flatMap((id) => findEntry(id) ?? []));
  const next = $derived(CHALLENGES[CHALLENGES.indexOf(c) + 1]);
  const tried = $derived(judge.last?.id === c.id ? judge.last : null);
  const changed = $derived(!!tried && tried.version !== doc.version);
  const best = $derived(progress.data.solved[c.id]);
  /** How many parts my way takes. */
  const mine = $derived(countParts(c.bench(true)) - countParts(c.bench(false)));
  let hints = $state(0);
  /** It works, but it is the way that was shown. */
  let shown = $state(false);
  let result = $state<HTMLElement>();

  const parts = (n: number): string => (n === 1 ? '1 part' : `${n} parts`);

  async function tryOut(): Promise<void> {
    sfx.play('click');
    const v = await judge.try(c.id);
    if (!v) return;
    shown = v.solved && sameWay(doc.circuit, c.bench(true));
    if (v.solved && !shown) progress.solve(c.id, v.parts);
    sfx.play(v.solved ? 'jingle' : 'error');
    await tick();
    // (A long text is read from its beginning.)
    result?.scrollIntoView({ block: v.solved ? 'start' : 'nearest' });
  }

  function hint(): void {
    hints++;
    sfx.play('tick');
  }

  /** A line of the table: what should come out, and what did. */
  const rows = $derived(
    c.table
      ? ways(c.table.inputs.length).map((inputs, k) => {
          const want = c.table!.rule(...inputs);
          const got = tried?.rows?.[k]?.got;
          return { inputs, want, got, right: !!got && want.every((w, i) => w === got[i]) };
        })
      : [],
  );

  const lamp = (on: boolean | null): string => (on === null ? 'glimmers' : on ? 'shines' : 'dark');
</script>

{#snippet light(on: boolean | null)}
  <span class="lamp" class:on class:dim={on === null} title={lamp(on)}>
    <span class="sr-only">{lamp(on)}</span>
  </span>
{/snippet}

<div class="body scroll">
  <h2>{c.title}</h2>
  {#if best !== undefined}
    <p class="best"><Icon name="check" size={16} /> Solved with {parts(best)}</p>
  {/if}
  <RichText text={c.goal} />

  {#if c.table}
    <table>
      <thead>
        <tr>
          {#each c.table.inputs as name (name)}<th scope="col">{name}</th>{/each}
          {#each c.table.outputs as name (name)}<th scope="col" class="out">{name}</th>{/each}
          <th scope="col" class="yours">{tried?.rows ? 'Yours' : ''}</th>
        </tr>
      </thead>
      <tbody>
        {#each rows as r, k (k)}
          <tr class:right={r.right} class:wrong={r.got && !r.right}>
            {#each r.inputs as on, i (i)}<td class:yes={on}>{on ? 'yes' : 'no'}</td>{/each}
            {#each r.want as on, i (i)}<td class="out">{@render light(on)}</td>{/each}
            <td class="yours">
              {#if r.got}
                <span class="got">
                  {#each r.got as on, i (i)}{@render light(on)}{/each}
                  <Icon name={r.right ? 'check' : 'close'} size={16} title={r.right ? 'right' : 'wrong'} />
                </span>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}

  <div class="result" role="status" bind:this={result}>
    {#if tried}
      <ul class:old={changed}>
        {#each tried.findings as f, k (k)}
          <li class:ok={f.ok}>
            <Icon name={f.ok ? 'check' : 'close'} size={16} title={f.ok ? 'Good:' : 'Not yet:'} />
            <span>{tidy(f.text)}</span>
          </li>
        {/each}
      </ul>
      {#if tried.solved}
        <div class="done">
          <h3>Solved!</h3>
          <RichText text={c.done} />
          <p class="muted">
            {#if shown}
              That was my way. Now start again and find one of your own.
            {:else}
              It took you {parts(tried.parts)}. My way takes {parts(mine)}{tried.parts < mine
                ? ', so yours is better.'
                : '.'}
            {/if}
          </p>
          {#if next}
            <a class="btn btn-sm" href={href('sandbox', [], { challenge: next.id })}>
              <Icon name="flag" size={16} /> Next: {next.title}
            </a>
          {/if}
        </div>
      {:else if changed}
        <p class="muted">You have changed something since. Try it again?</p>
      {/if}
    {/if}
  </div>

  {#if hints}
    <ol>
      {#each c.hints.slice(0, hints) as text (text)}<li><span><RichText {text} inline /></span></li>{/each}
    </ol>
  {/if}
  <p class="row">
    {#if hints < c.hints.length}
      <button class="btn btn-sm" onclick={hint}>
        <Icon name="bulb" size={16} />
        {hints ? 'Another hint' : 'Give me a hint'}
      </button>
    {:else}
      <button class="btn btn-sm" title="Put one way to do it on the bench" onclick={onshow}>
        <Icon name="eye" size={16} /> Show me one way
      </button>
    {/if}
  </p>

  {#if read.length}
    <p class="row">
      <span class="muted">Read about</span>
      {#each read as entry (entry.id)}
        <GuideLink class="btn btn-sm" id={entry.id}>{entry.title}</GuideLink>
      {/each}
    </p>
  {/if}
  <div class="row">
    <button class="btn btn-sm" title="Load the bench as it was at first" onclick={onrestart}>
      <Icon name="reset" size={16} /> Start again
    </button>
    <a class="btn btn-sm" href={href('challenges')}><Icon name="flag" size={16} /> More challenges</a>
  </div>
</div>
<footer>
  <button class="btn btn-primary" disabled={judge.busy} onclick={() => void tryOut()}>
    <Icon name="check" size={16} />
    {judge.busy ? 'Trying it out…' : 'Does it work?'}
  </button>
</footer>

<style>
  .body {
    flex: 1;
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
  .body > :global(*) {
    margin: 0 0 12px;
  }
  .best {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--ui-ok);
    font-size: 15px;
  }
  footer {
    flex: none;
    display: flex;
    padding: 8px 12px 10px;
    border-top: 2px solid var(--c0);
    background: var(--ui-panel-hi);
  }
  footer .btn {
    flex: 1;
  }

  /* ---------------------------------------------------------------- the table */
  table {
    width: 100%;
    border-collapse: collapse;
    background: var(--c0);
    text-align: center;
  }
  th {
    padding: 4px 4px 2px;
    color: var(--ui-text-dim);
    font-weight: 400;
    font-size: 15px;
  }
  td {
    padding: 3px 4px;
    border-top: 2px solid var(--ui-panel);
    color: var(--ui-text-dim);
  }
  td.yes {
    color: var(--ui-text);
  }
  .yours {
    width: 28%;
  }
  .got {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .right .got {
    color: var(--ui-ok);
  }
  .wrong .got {
    color: var(--ui-danger);
  }
  .lamp {
    display: inline-block;
    width: 12px;
    height: 12px;
    vertical-align: -1px;
    border: 2px solid var(--ui-border);
  }
  .lamp.on {
    border-color: var(--ui-warn);
    background: var(--ui-warn);
  }
  .lamp.dim {
    border-color: var(--ui-warn);
  }

  /* ---------------------------------------------------------------- what came of it */
  .result:empty {
    margin: 0;
  }
  ul,
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .result li {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    color: var(--ui-danger);
  }
  .result li.ok {
    color: var(--ui-ok);
  }
  .result li :global(.icon) {
    flex: none;
    margin-top: 3px;
  }
  .result li span {
    color: var(--ui-text);
  }
  .old {
    opacity: 0.6;
  }
  .result > p {
    margin: 6px 0 0;
  }
  .done {
    margin-top: 10px;
    padding: 10px;
    background: var(--c0);
    border-left: 4px solid var(--ui-ok);
  }
  .done h3 {
    margin: 0 0 8px;
    color: var(--ui-ok);
  }
  .done p {
    margin: 8px 0;
  }
  ol {
    counter-reset: step;
    gap: 10px;
  }
  ol li {
    counter-increment: step;
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }
  ol li::before {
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
