<script lang="ts">
  import { ICONS, bitmapToPath, type IconName } from '../../assets/icons';

  interface Props {
    name: IconName;
    /** Rendered size in CSS pixels; multiples of 12 stay perfectly crisp. */
    size?: number;
    title?: string;
  }

  let { name, size = 24, title }: Props = $props();

  const path = $derived(bitmapToPath(ICONS[name]));
</script>

<svg
  class="icon"
  width={size}
  height={size}
  viewBox="0 0 12 12"
  shape-rendering="crispEdges"
  aria-hidden={title ? undefined : 'true'}
  role={title ? 'img' : undefined}
>
  {#if title}<title>{title}</title>{/if}
  <path d={path} fill="currentColor" />
</svg>

<style>
  .icon {
    display: inline-block;
    flex: none;
    vertical-align: middle;
  }
</style>
