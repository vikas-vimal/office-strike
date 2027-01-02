/** `?fx=off` in the address leaves out the added picture effects, to compare them with and without. */
export const fxOn = new URLSearchParams(globalThis.location?.search ?? '').get('fx') !== 'off';
