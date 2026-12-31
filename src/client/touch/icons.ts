/** Line drawings for the on-screen buttons, on a 24 by 24 grid. */
const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  fire: svg('<path d="M9 21h6M9 18h6v-7c0-3.5-1.5-6.5-3-8-1.5 1.5-3 4.5-3 8z"/><path d="M9 14h6"/>'),
  aim: svg('<circle cx="12" cy="12" r="7.5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>'),
  jump: svg('<path d="M6 12l6-6 6 6M6 18l6-6 6 6"/>'),
  crouch: svg('<path d="M6 6l6 6 6-6M6 12l6 6 6-6"/>'),
  reload: svg('<path d="M19 9a7.5 7.5 0 1 0 .5 5"/><path d="M20 4v5h-5"/>'),
  frag: svg('<circle cx="12" cy="14.5" r="6.5"/><path d="M9.500 8.500V5h5v3.500M14.500 5.500l4 1.500v4"/>'),
  flash: svg('<path d="M12 2v5M12 17v5M2 12h5M17 12h5M5 5l3.500 3.500M15.500 15.500L19 19M19 5l-3.500 3.500M8.500 15.500L5 19"/><circle cx="12" cy="12" r="2.500"/>'),
  smoke: svg('<path d="M7 18h10a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.700-1.200A4.600 4.600 0 0 0 7 18z"/>'),
  grenade: svg('<circle cx="12" cy="14" r="7"/><path d="M10 7V4h4v3"/>'),
  pause: svg('<path d="M8 5v14M16 5v14" stroke-width="3"/>'),
  cancel: svg('<path d="M6 6l12 12M18 6L6 18" stroke-width="2.4"/>'),
} satisfies Record<string, string>;
