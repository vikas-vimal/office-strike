import type { GrenadeDef } from '../../core/grenades';

const RADIUS = 5;
const SECONDS = 15;

export const smoke: GrenadeDef = {
  id: 'smoke', name: 'Smoke grenade', perLife: 2, fuseSec: 1.6, throwSpeed: 23.8,
  burst(context) {
    context.smoke(RADIUS, SECONDS);
  },
};
