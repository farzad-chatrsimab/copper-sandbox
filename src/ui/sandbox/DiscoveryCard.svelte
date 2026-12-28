<script lang="ts">
  /** Something was discovered: what it is, and where there is more to read about it. */
  import { untrack } from 'svelte';
  import { DISCOVERIES } from '../../content/story';
  import GuideLink from '../components/GuideLink.svelte';
  import Icon from '../components/Icon.svelte';
  import RichText from '../components/RichText.svelte';
  import { href } from '../route';
  import { story, type Found } from '../state/story.svelte';

  interface Props {
    found: Found;
    /** There is little room: begin with the title, and tell the rest when somebody taps on it. */
    small: boolean;
  }
  let { found, small }: Props = $props();

  let open = $state(untrack(() => !small));

  const { discovery, more, count } = $derived(found);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="card"
  class:open
  onmouseenter={() => story.hold(true)}
  onmouseleave={() => story.hold(false)}
  onfocusin={() => story.hold(true)}
  onfocusout={() => story.hold(false)}
>
  <span class="star"><Icon name="star" size={24} /></span>
  {#if open}
    <div class="text">
      <p class="title">{discovery.title}</p>
      <p><RichText inline text={more ? `${discovery.text} ${more}` : discovery.text} /></p>
      <p class="more">
        {#if discovery.guide[0]}<GuideLink id={discovery.guide[0]}>Read about it</GuideLink>{/if}
        <a class="count" href={href('discoveries')}>{count} of {DISCOVERIES.length} discoveries</a>
      </p>
    </div>
  {:else}
    <button
      class="text title"
      title="Read about it"
      onclick={() => {
        open = true;
        story.hold(true);
      }}
    >
      {discovery.title}
    </button>
  {/if}
  <button class="x" aria-label="Dismiss" onclick={() => story.dismiss()}>
    <Icon name="close" size={16} />
  </button>
</div>

<style>
  .card {
    pointer-events: auto;
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 8px 8px 8px 12px;
    background: var(--c0);
    color: var(--ui-text);
    border: 2px solid var(--ui-accent);
    box-shadow: 4px 4px 0 0 rgb(0 0 0 / 0.5);
    font-size: 17px;
    line-height: 1.3;
    animation: rise 0.24s steps(4) both;
  }
  .open {
    width: min(520px, 100%);
  }
  .star {
    flex: none;
    color: var(--ui-accent);
    animation: twinkle 0.6s steps(2) 2;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }
  p {
    margin: 0;
  }
  .title {
    font-family: var(--font-head);
    font-size: 12px;
    line-height: 1.6;
    color: var(--ui-accent);
  }
  button.title {
    padding: 3px 0;
    background: none;
    border: 0;
    text-align: left;
    cursor: pointer;
  }
  .more {
    align-self: stretch;
    display: flex;
    justify-content: space-between;
    gap: 12px;
    font-size: 16px;
  }
  .count {
    margin-left: auto;
    color: var(--ui-text-dim);
  }
  .x {
    flex: none;
    display: grid;
    padding: 2px;
    background: none;
    border: 0;
    color: var(--ui-text-dim);
    cursor: pointer;
  }
  @keyframes rise {
    from {
      transform: translateY(24px);
      opacity: 0;
    }
  }
  @keyframes twinkle {
    50% {
      color: var(--c5);
      transform: scale(1.15);
    }
  }
</style>
