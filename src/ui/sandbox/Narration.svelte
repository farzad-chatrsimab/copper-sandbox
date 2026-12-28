<script lang="ts">
  /**
   * What goes on, in words. Pointing at a name shows the part on the bench. The last line is
   * enough most of the time; the ones before it can be read again.
   */
  import { tick } from 'svelte';
  import { sfx } from '../../audio/sfx';
  import { parseLine, plain, tidy } from '../../content/rich';
  import { bare } from '../../content/story';
  import Icon from '../components/Icon.svelte';
  import { doc } from '../state/doc.svelte';
  import { pointed } from '../state/pointed.svelte';
  import { sim } from '../state/sim.svelte';
  import { story } from '../state/story.svelte';

  interface Props {
    /** Select a part and bring it into view. */
    onfocus: (parts: string[], wires: string[]) => void;
    /** How much room the words take (px): a long text covers a bit of the bench. */
    height: number;
  }
  let { onfocus, height = $bindable() }: Props = $props();

  /** All the lines are showing. */
  let open = $state(false);
  let box: HTMLElement | undefined = $state();

  const lines = $derived(story.lines);
  const last = $derived(lines.at(-1) ?? '');
  const shown = $derived(open ? lines : lines.slice(-1));

  /** Which part goes by a name. */
  const parts = $derived(
    new Map([...(doc.netlist?.parts ?? [])].reverse().map((p) => [tidy(bare(p)), p.id])),
  );

  // The newest line is at the bottom, so that is where to look.
  $effect(() => {
    if (shown.length > 1) void tick().then(() => box?.scrollTo({ top: box.scrollHeight }));
  });

  // (The line with the name under the pointer may be gone before the pointer is.)
  $effect(() => {
    void shown;
    return () => pointed.clear('words');
  });
</script>

<!-- (All on one line: a line break would put a space between the words.) -->
<!-- prettier-ignore -->
{#snippet words(line: string)}{#each parseLine(line) as bit, i (i)}{@const id = bit.kind === 'strong' ? parts.get(bit.text) : undefined}{#if id}<button
      class="name" title="Show it" onclick={() => (onfocus([id], []), sfx.play('click'))}
      onmouseenter={() => pointed.set('words', id, null)} onmouseleave={() => pointed.clear('words')}
      onfocus={() => pointed.set('words', id, null)} onblur={() => pointed.clear('words')}>{bit.text}</button>{:else if bit.kind === 'strong'}<strong>{bit.text}</strong>{:else}{bit.text}{/if}{/each}{/snippet}

<section class="narration" aria-label="What's happening?">
  <p class="sr-only" aria-live="polite">{plain(last)}</p>
  <div class="box" class:open bind:clientHeight={height}>
    <span class="who"><Icon name="speech" size={24} /></span>
    <div class="said scroll" bind:this={box}>
      {#if !last}
        <p class="muted">
          {#if !sim.powered}
            Switch the power on, and you can read here what is happening.
          {:else if !sim.running}
            Time stands still.
          {:else}…{/if}
        </p>
      {:else}
        {#each shown as line, i (lines.length - shown.length + i + line)}
          <p class:old={i < shown.length - 1}>{@render words(line)}</p>
        {/each}
      {/if}
    </div>
    <button
      class="btn btn-sm btn-ghost btn-icon more"
      aria-expanded={open}
      aria-label="Earlier lines"
      title={open ? 'Only the last line' : 'What was that? Read the earlier lines again'}
      disabled={lines.length < 2 && !open}
      onclick={() => ((open = !open), sfx.play('click'))}
    >
      <Icon name={open ? 'chevronDown' : 'chevronUp'} size={16} />
    </button>
  </div>
</section>

<style>
  /* It always takes the same room, so that the bench stands still. A long text grows upwards. */
  .narration {
    position: relative;
    z-index: 5;
    flex: none;
    height: 60px;
  }
  .box {
    position: absolute;
    inset: auto 0 0;
    min-height: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 5px 8px 5px 12px;
    background: var(--c0);
    border-top: 2px solid var(--ui-border);
  }
  .box.open {
    align-items: flex-start;
  }
  .who {
    flex: none;
    display: flex;
    color: var(--ui-accent);
  }
  .said {
    flex: 1;
    min-width: 0;
    max-height: 32vh;
    font-size: 18px;
    line-height: 1.3;
  }
  p {
    margin: 0;
    max-width: 90ch;
  }
  .said p:not(.old) {
    animation: say 0.16s steps(3) both;
  }
  .old {
    margin-bottom: 6px;
    color: var(--ui-text-dim);
  }
  strong,
  .name {
    font-weight: 600;
    color: var(--ui-accent);
  }
  .name {
    display: inline;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .name:hover,
  .name:focus-visible {
    background: var(--ui-panel-hi);
    box-shadow: 0 2px 0 0 var(--ui-accent);
  }
  .more {
    flex: none;
  }
  @keyframes say {
    from {
      opacity: 0;
      transform: translateY(4px);
    }
  }
  @media (max-width: 600px) {
    .narration {
      height: 76px;
    }
    .box {
      gap: 8px;
      padding-left: 8px;
    }
    .said {
      font-size: 16px;
    }
  }
</style>
