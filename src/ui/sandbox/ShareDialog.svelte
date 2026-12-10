<script lang="ts">
  import { sfx } from '../../audio/sfx';
  import Icon from '../components/Icon.svelte';
  import Modal from '../components/Modal.svelte';
  import { doc } from '../state/doc.svelte';
  import { exportCircuit, LONG_LINK, shareLink } from '../state/share';
  import { toast } from '../state/toast.svelte';

  interface Props {
    open: boolean;
    onclose: () => void;
  }
  let { open, onclose }: Props = $props();

  const link = $derived.by(() => {
    void doc.version;
    return open ? shareLink(doc.circuit) : '';
  });

  let input: HTMLInputElement | undefined = $state();

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(link);
      sfx.play('jingle');
      toast('Link copied. Anyone who opens it gets their own copy to play with.', 'ok', 5000);
    } catch {
      input?.select();
      toast('Copying is blocked here: the link is selected, so press Ctrl+C (⌘C on a Mac).', 'warn', 6000);
    }
  }
</script>

<Modal {open} title="Share this circuit" {onclose}>
  <p>
    The whole circuit travels inside the link: no account and no server. Whoever opens it gets their own copy
    to change, break and remix.
  </p>
  <label class="field">
    <span>Link</span>
    <input
      bind:this={input}
      type="text"
      readonly
      value={link}
      onfocus={(e) => (e.currentTarget as HTMLInputElement).select()}
    />
  </label>
  <p class="muted small">{link.length.toLocaleString()} characters</p>
  {#if link.length > LONG_LINK}
    <p class="warn">
      This is a long link: some chat apps and email programs cut links this long. If it doesn't open, share
      the file instead.
    </p>
  {/if}
  <div class="row">
    <button class="btn btn-primary" onclick={() => void copy()}>
      <Icon name="copy" size={16} /> Copy link
    </button>
    <button class="btn" onclick={() => exportCircuit(doc.circuit)}>
      <Icon name="download" size={16} /> Download file
    </button>
  </div>
</Modal>

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
  }
  .small {
    font-size: 15px;
    margin: 4px 0 0;
  }
  .warn {
    color: var(--ui-warn);
  }
  input {
    width: 100%;
  }
</style>
