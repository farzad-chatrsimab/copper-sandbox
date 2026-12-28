<script lang="ts">
  /** A link to a page of the Field Guide. On the bench it opens over it, and doesn't lead away. */
  import type { Snippet } from 'svelte';
  import { getReader } from '../links';
  import { href } from '../route';

  interface Props {
    id: string;
    class?: string;
    title?: string;
    children: Snippet;
  }
  let { id, class: look, title, children }: Props = $props();

  const open = getReader();
</script>

<!-- (Tight, so that no spaces get in between the words of a text.) -->
<!-- prettier-ignore -->
<a class={look} {title} href={href('guide', [id])} onclick={(e) => open(e, id)}>{@render children()}</a>
