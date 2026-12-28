<script lang="ts">
  /** Every page of the app. (App.svelte loads all of this while the boot screen is showing.) */
  import PageShell from './components/PageShell.svelte';
  import Challenges from './pages/Challenges.svelte';
  import Discoveries from './pages/Discoveries.svelte';
  import Guide from './pages/Guide.svelte';
  import Scenarios from './pages/Scenarios.svelte';
  import { router } from './router.svelte';
  import Sandbox from './sandbox/Sandbox.svelte';
  import SettingsPanel from './SettingsPanel.svelte';
  import StartMenu from './StartMenu.svelte';
</script>

{#if router.route.name === 'menu'}
  <StartMenu />
{:else if router.route.name === 'sandbox'}
  <Sandbox />
{:else if router.route.name === 'settings'}
  <PageShell title="Settings" subtitle="Saved in this browser.">
    <SettingsPanel />
  </PageShell>
{:else if router.route.name === 'guide'}
  <Guide />
{:else if router.route.name === 'scenarios'}
  <Scenarios />
{:else if router.route.name === 'challenges'}
  <Challenges />
{:else if router.route.name === 'discoveries'}
  <Discoveries />
{:else}
  <PageShell title="Open circuit" subtitle="404: no current flows to this address.">
    <p>That page doesn't exist. Somebody forgot to close the loop!</p>
  </PageShell>
{/if}
