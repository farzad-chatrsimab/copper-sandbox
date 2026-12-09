<script lang="ts">
  import { sfx } from './audio/sfx';
  import BootScreen from './ui/BootScreen.svelte';
  import PageShell from './ui/components/PageShell.svelte';
  import { router } from './ui/router.svelte';
  import SettingsPanel from './ui/SettingsPanel.svelte';
  import StartMenu from './ui/StartMenu.svelte';
  import { settings } from './ui/state/settings.svelte';

  // Show the self-test only on a cold start of the menu (shared links jump straight in).
  let booted = $state(!settings.data.showBoot || router.route.name !== 'menu');

  $effect(() => {
    sfx.setEnabled(settings.data.sound);
    sfx.setVolume(settings.data.volume);
  });

  function unlockAudio(): void {
    sfx.unlock();
  }
</script>

<svelte:window onpointerdown={unlockAudio} onkeydown={unlockAudio} />

{#if !booted}
  <BootScreen onDone={() => (booted = true)} />
{:else if router.route.name === 'menu'}
  <StartMenu />
{:else if router.route.name === 'sandbox'}
  <PageShell title="Workbench" subtitle="Breadboards, parts and wires.">
    <p>The workbench is being built. Come back soon to place parts, wire them and switch the power on!</p>
  </PageShell>
{:else if router.route.name === 'settings'}
  <PageShell title="Settings" subtitle="Saved in this browser.">
    <SettingsPanel />
  </PageShell>
{:else if router.route.name === 'guide'}
  <PageShell title="Field Guide" subtitle="An encyclopedia of every part and idea.">
    <p>The Field Guide is being written. Come back soon!</p>
  </PageShell>
{:else if router.route.name === 'scenarios'}
  <PageShell title="Starter scenarios" subtitle="Ready-made circuits to load and remix, in any order.">
    <p>Scenarios are on their way.</p>
  </PageShell>
{:else if router.route.name === 'challenges'}
  <PageShell title="Challenges" subtitle="Optional puzzles, purely for fun.">
    <p>Challenges are on their way.</p>
  </PageShell>
{:else}
  <PageShell title="Open circuit" subtitle="404: no current flows to this address.">
    <p>That page doesn't exist. Somebody forgot to close the loop!</p>
  </PageShell>
{/if}

{#if settings.data.crt}
  <div class="crt-overlay" aria-hidden="true"></div>
{/if}
