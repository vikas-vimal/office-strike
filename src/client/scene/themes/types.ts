import type * as THREE from 'three';
import type { Grade } from '../post/frameFx';
import type { Look, SkyName } from '../look';
import type { WeatherName } from '../weather';

export interface Scenery { object: THREE.Object3D; update?(seconds: number): void }

/** How a map looks: sky, light, haze, weather and what stands beyond its edge. */
export interface Theme {
  sky: SkyName;
  /** brightness of the sky picture, and of the light it throws back on surfaces */
  skyLight: { backdrop: number; bounce: number };
  sun: { color: number; strength: number };
  /** light on the sides turned away from the sun; leave out under a soft sky */
  fill?: { color: number; strength: number };
  fog: { color: number; near: number; far: number };
  weather: WeatherName;
  /** the colour mood laid over the finished picture */
  grade: Grade;
  /** box kinds that hold rain puddles */
  puddles?: string[];
  scenery(half: number, look: Look): Scenery;
}
