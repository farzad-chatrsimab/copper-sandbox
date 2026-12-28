<script lang="ts">
  /** A page of the Field Guide over the bench, so that reading it doesn't lead away from there. */
  import { findEntry } from '../../content/guide';
  import Icon from '../components/Icon.svelte';
  import Modal from '../components/Modal.svelte';
  import EntryView from '../guide/EntryView.svelte';
  import { href } from '../route';
  import { reader } from '../state/reader.svelte';

  const entry = $derived(findEntry(reader.id));
</script>

<Modal open={!!entry} title="Field Guide" width={736} onclose={() => reader.close()}>
  {#snippet tools()}
    {#if reader.trail.length > 1}
      <button class="btn btn-sm" onclick={() => reader.back()}><Icon name="back" size={16} /> Back</button>
    {/if}
    <a class="btn btn-sm" href={href('guide')}><Icon name="book" size={16} /> All pages</a>
  {/snippet}
  {#if entry}<EntryView {entry} />{/if}
</Modal>

<style>
  a {
    text-decoration: none;
  }
</style>
