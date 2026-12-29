<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import { href } from '../route';

  interface Props {
    title: string;
    subtitle?: string;
    children: Snippet;
    actions?: Snippet;
  }
  let { title, subtitle, children, actions }: Props = $props();
</script>

<div class="page">
  <header class="bar">
    <a class="btn btn-ghost" href={href('menu')} aria-label="Back to the start menu">
      <Icon name="chevronRight" size={24} />
      <span class="back">Menu</span>
    </a>
    <div class="heading">
      <h1>{title}</h1>
      {#if subtitle}<p class="muted">{subtitle}</p>{/if}
    </div>
    <div class="actions">
      {#if actions}{@render actions()}{/if}
      <a class="btn" href={href('sandbox')}><Icon name="breadboard" size={24} /> Bench</a>
    </div>
  </header>
  <main class="content scroll">
    {@render children()}
  </main>
</div>

<style>
  .page {
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 12px clamp(12px, 3vw, 32px);
    background: var(--ui-panel);
    border-bottom: 2px solid var(--ui-panel-hi);
  }
  .bar :global(.icon) {
    transform: scaleX(-1);
  }
  .actions :global(.icon) {
    transform: none;
  }
  .heading {
    flex: 1;
    min-width: 0;
  }
  .heading h1 {
    font-size: 16px;
    margin: 0;
    color: var(--ui-accent);
  }
  .heading p {
    margin: 4px 0 0;
    font-size: 17px;
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  .content {
    flex: 1;
    padding: clamp(12px, 3vw, 32px);
    max-width: 1100px;
    width: 100%;
    margin: 0 auto;
  }
  /* Phones: the title gets a line of its own. */
  @media (max-width: 600px) {
    .bar {
      flex-wrap: wrap;
      gap: 8px;
      padding-block: 8px;
    }
    .actions {
      margin-left: auto;
    }
    .heading {
      order: 1;
      flex-basis: 100%;
    }
  }
  /* A phone on its side: the page itself needs the room. */
  @media (max-height: 499.98px) {
    .bar {
      padding-block: 4px;
    }
    .heading p {
      display: none;
    }
  }
</style>
