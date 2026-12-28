<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import { toasts } from '../state/toast.svelte';

  interface Props {
    /** Something bigger to tell, above the messages. */
    children?: Snippet;
  }
  let { children }: Props = $props();

  const ICON = { info: 'info', ok: 'check', warn: 'warning', error: 'warning' } as const;
</script>

<div class="toasts" role="status" aria-live="polite">
  {@render children?.()}
  {#each toasts.list as t (t.id)}
    <div class="toast {t.kind}">
      <Icon name={ICON[t.kind]} size={16} />
      <span>{t.text}</span>
      {#if t.action}
        <button
          class="btn btn-sm act"
          onclick={() => {
            t.action?.run();
            toasts.dismiss(t.id);
          }}
        >
          {t.action.label}
        </button>
      {/if}
      <button class="x" aria-label="Dismiss" onclick={() => toasts.dismiss(t.id)}>
        <Icon name="close" size={16} />
      </button>
    </div>
  {/each}
</div>

<style>
  .toasts {
    position: fixed;
    left: 50%;
    /* Clear of the status line and the bars at the bottom of the workbench. */
    bottom: var(--toasts-bottom, 76px);
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    z-index: 50;
    pointer-events: none;
    width: min(560px, calc(100vw - 24px));
  }
  .toast {
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 8px 8px 12px;
    background: var(--c0);
    color: var(--ui-text);
    border: 2px solid var(--ui-info);
    box-shadow: 4px 4px 0 0 rgb(0 0 0 / 0.5);
    font-size: 17px;
    animation: pop 0.12s steps(3) both;
  }
  .toast.ok {
    border-color: var(--ui-ok);
  }
  .toast.warn {
    border-color: var(--ui-warn);
  }
  .toast.error {
    border-color: var(--ui-danger);
  }
  .act {
    margin-left: auto;
  }
  .x {
    background: none;
    border: 0;
    color: var(--ui-text-dim);
    cursor: pointer;
    padding: 2px;
    display: grid;
  }
  @keyframes pop {
    from {
      transform: translateY(8px);
      opacity: 0;
    }
  }
</style>
