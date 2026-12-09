import '@fontsource/press-start-2p';
import '@fontsource/pixelify-sans';
import '@fontsource/pixelify-sans/600.css';
import '@fontsource/vt323';
import './styles/global.css';

import { mount } from 'svelte';
import App from './App.svelte';
import { settings } from './ui/state/settings.svelte';
import { applyTheme } from './styles/tokens';

// Apply the saved palette before the first paint so nothing flashes.
applyTheme(settings.data.theme, document.documentElement);

const app = mount(App, {
  target: document.getElementById('app')!,
});

export default app;
