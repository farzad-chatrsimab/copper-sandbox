import { MediaQuery } from 'svelte/reactivity';

/** The page is worked with fingers here, and not with a mouse. (Texts speak of taps then.) */
export const finger = new MediaQuery('pointer: coarse');
