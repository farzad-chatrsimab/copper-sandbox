<script lang="ts">
  /** How much there is to a challenge: one, two or three bolts. */
  import Icon from './Icon.svelte';

  interface Props {
    level: 1 | 2 | 3;
  }
  let { level }: Props = $props();

  const WORDS = { 1: 'A few parts', 2: 'Some thinking', 3: 'A tough one' } as const;
</script>

<span class="level" title={WORDS[level]}>
  <span class="sr-only">{WORDS[level]}</span>
  {#each [1, 2, 3] as n (n)}<span class:off={n > level}><Icon name="bolt" size={12} /></span>{/each}
</span>

<style>
  .level {
    flex: none;
    display: inline-flex;
    color: var(--ui-warn);
  }
  .level > span {
    display: flex;
  }
  .off {
    color: var(--ui-border);
  }
</style>
