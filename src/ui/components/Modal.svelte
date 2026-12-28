<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  interface Props {
    open: boolean;
    title: string;
    onclose: () => void;
    children: Snippet;
    /** Buttons beside the one that closes it. */
    tools?: Snippet;
    /** As wide as this if there is room (CSS pixels). */
    width?: number;
  }
  let { open, title, onclose, children, tools, width = 560 }: Props = $props();

  let dialog: HTMLDialogElement;

  // The native <dialog> traps focus, handles Esc and restores focus on close.
  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  });
</script>

<dialog
  bind:this={dialog}
  style:--width="{width}px"
  aria-label={title}
  {onclose}
  onclick={(e) => {
    if (e.target === dialog) onclose();
  }}
>
  {#if open}
    <div class="frame">
      <header>
        <h2>{title}</h2>
        {@render tools?.()}
        <button class="btn btn-ghost btn-icon" aria-label="Close" onclick={onclose}>
          <Icon name="close" size={24} />
        </button>
      </header>
      <div class="body scroll">{@render children()}</div>
    </div>
  {/if}
</dialog>

<style>
  dialog {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--ui-text);
    width: min(var(--width), calc(100vw - 24px));
    max-height: calc(100dvh - 48px);
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.6);
  }
  .frame {
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - 48px);
    background: var(--ui-panel);
    border: 4px solid var(--ui-panel-hi);
    box-shadow: 8px 8px 0 0 var(--c0);
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 8px 8px 16px;
    border-bottom: 2px solid var(--c0);
  }
  h2 {
    flex: 1;
    margin: 0;
    font-size: 14px;
    color: var(--ui-accent);
  }
  .body {
    padding: 16px;
    min-height: 0;
  }
</style>
