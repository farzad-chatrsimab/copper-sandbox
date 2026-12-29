<script lang="ts">
  /** A text of a lesson, in the markup of content/rich.ts. */
  import { parseLine, parseText, type Inline } from '../../content/rich';
  import { linkOf } from '../links';
  import GuideLink from './GuideLink.svelte';

  interface Props {
    text: string;
    /** Only the words, with no paragraph around them. */
    inline?: boolean;
  }
  let { text, inline = false }: Props = $props();
</script>

<!-- (All on one line: a line break would put a space between the words.) -->
<!-- prettier-ignore -->
{#snippet words(line: Inline[])}{#each line as bit, i (i)}{#if bit.kind === 'strong'}<strong>{bit.text}</strong>{:else if bit.kind === 'em'}<em>{bit.text}</em>{:else if bit.kind === 'code'}<kbd>{bit.text}</kbd>{:else if bit.kind === 'link'}{@const link = linkOf(bit.to)}{#if link?.guide}<GuideLink id={link.guide}>{bit.text}</GuideLink>{:else if link}<a href={link.href} target={link.outside ? '_blank' : null} rel={link.outside ? 'noopener' : null}>{bit.text}</a>{:else}{bit.text}{/if}{:else}{bit.text}{/if}{/each}{/snippet}

{#if inline}
  {@render words(parseLine(text))}
{:else}
  <div class="rich">
    {#each parseText(text) as block, i (i)}
      {#if block.kind === 'p'}
        <p>{@render words(block.line)}</p>
      {:else if block.kind === 'list'}
        <ul>
          {#each block.items as item, k (k)}<li>{@render words(item)}</li>{/each}
        </ul>
      {:else}
        <p class="sum">
          {#each block.lines as line, k (k)}<span>{@render words(line)}</span>{/each}
        </p>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .rich > :global(*) {
    margin: 0 0 0.6em;
  }
  .rich > :global(*:last-child) {
    margin-bottom: 0;
  }
  ul {
    padding-left: 1.2em;
  }
  li {
    margin: 0 0 0.25em;
  }
  .sum {
    display: flex;
    flex-direction: column;
    padding: 6px 10px;
    background: var(--c0);
    border-left: 4px solid var(--c9);
    font-family: var(--font-mono);
    font-size: 1.15em;
    line-height: 1.2;
  }
  kbd {
    font-size: 0.95em;
    border-bottom-width: 3px;
  }
  strong {
    font-weight: 600;
    color: var(--ui-accent);
  }
  em {
    font-style: normal;
    text-decoration: underline;
    text-decoration-color: var(--ui-text-dim);
    text-underline-offset: 3px;
  }
</style>
