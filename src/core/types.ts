export type PlayerId = string;
export type Vec3 = { x: number; y: number; z: number };

export interface InputCmd {
  seq: number;
  moveX: number; // +1 = right
  moveZ: number; // +1 = forward
  yaw: number; // 0 looks down -Z
  pitch: number; // + looks up
  sprint: boolean;
  crouch: boolean;
  fire: boolean;
  aim: boolean; // looking down the sights
  reload: boolean;
  slot: number; // the weapon in hand: its place in the arsenal
  item: string; // id of the grenade or throwable chosen for the hand, or ''
  toss: boolean; // the chosen throwable leaves the hand now
  grenade: string; // id of the grenade thrown now, or ''
  use: boolean; // pick up a bag
  jump: boolean; // jump, or climb the ledge in front
  viewTimeMs: number; // match time the player was seeing
}

/** `kind` and `color` only affect how a box is drawn. */
export interface Box { center: Vec3; size: Vec3; kind?: string; color?: number; /** collision only; something else draws it */ hidden?: boolean }
/** Scenery inside the play area that never blocks anything. */
export interface Decor { kind: string; pos: Vec3; size: number; turn: number }
/** `turn` counts quarter turns */
export interface Prop { model: string; pos: Vec3; turn: number }
export interface MapDef { id: string; boxes: Box[];
  /** real objects to draw; their collision boxes are already in `boxes` */
  props?: Prop[]; spawns: Vec3[]; name?: string; theme?: string; decor?: Decor[];
  /** what the ground is made of, for the sound of footsteps */
  surface?: string }
export interface Climb { from: Vec3; to: Vec3; t: number; /** through a low opening: the body stays crouched */ low?: boolean } // t runs 0..1
/** pos = feet. A body with no `grounded` is standing on something. */
export interface Body { pos: Vec3; velY: number; crouched: boolean; grounded?: boolean; climb?: Climb | null; /** seconds the player still counts as firing */ firingLeft?: number }

/** How a gun kicks the view. Angles are in degrees, fired from the hip; up and right are positive. */
export interface RecoilDef {
  /** the kick of each shot of a spray, as [up, right] */
  pattern: readonly (readonly [number, number])[];
  /** once the pattern has run out, it repeats from this shot */
  repeatFrom: number;
  /** each kick is up to this share bigger or smaller, at random */
  vary: number;
  /** seconds after a shot before the view starts to settle back, and how fast it then does (per second) */
  holdSec: number;
  recoverRate: number;
  /** after this long without a shot, the pattern starts again from its first kick */
  resetSec: number;
}

/** What a player looks through when aiming. `fov` is how much the screen shows from top to bottom, in degrees. */
export interface SightDef { kind: 'iron' | 'dot' | 'scope'; fov: number }

export interface WeaponDef {
  id: string;
  muzzleSpeed: number;
  dragK: number;
  /** what one body hit takes, at its strongest */
  damage: number;
  /** a head hit takes this many times as much */
  headMultiplier: number;
  /**
   * For a gun that loses strength with distance: full up to `fromM` metres, then falling in a straight line
   * to `minDamage` at `toM`, and never below it. Without it the gun hits as hard at any distance.
   */
  falloff?: { fromM: number; toM: number; minDamage: number };
  fireIntervalSec: number;
  magSize: number;
  reserve: number; // spare rounds at spawn
  name: string;
  automatic: boolean;
  reloadSec: number;
  /** the distance at which the bullet crosses the sight line; nearer it is a little high, farther it drops */
  zeroM: number;
  recoil: RecoilDef;
  sight: SightDef;
}

export interface PlayerSnapshot {
  id: PlayerId;
  name: string;
  teamId: string;
  pos: Vec3;
  velY: number;
  yaw: number;
  pitch: number;
  crouched: boolean;
  grounded: boolean;
  climb: Climb | null;
  firingLeft: number; // slows a sprint; the client needs it to predict its own movement
  health: number;
  alive: boolean;
  ammo: number;
  reserve: number;
  weapon: string;
  reloading: boolean;
  grenades: Record<string, number>;
  throwWait: number; // seconds until the next grenade may be thrown
  items: string[]; // throwables carried
  itemWait: number; // seconds until the next throwable may be thrown
  gunsEmpty: boolean; // no rounds left in any gun
  kills: number;
  deaths: number;
  lastSeq: number;
}
export interface ThrownSnapshot { id: number; kind: string; pos: Vec3 }
/** a throwable in the air, or lying where it fell */
export interface ItemSnapshot extends ThrownSnapshot { lying: boolean }
export interface Snapshot { timeMs: number; remainingSec: number; players: PlayerSnapshot[]; grenades: ThrownSnapshot[]; thrown: ItemSnapshot[]; bags: { id: number; pos: Vec3 }[];
  /** bazookas lying on the map for whoever reaches one first; left out when the match has none */
  pickups?: ThrownSnapshot[] }

export type MatchEvent =
  | { type: 'kill'; killer: PlayerId; victim: PlayerId; /** id of the gun, grenade or item that did it */ weapon: string }
  | { type: 'hit'; by: PlayerId; on: PlayerId; damage: number }
  | { type: 'respawn'; id: PlayerId }
  | { type: 'shot'; by: PlayerId; weapon: string; pos: Vec3 }
  | { type: 'impact'; by: PlayerId; from: Vec3; pos: Vec3; normal: Vec3; surface: 'world' | 'player' | 'none' }
  | { type: 'throw'; by: PlayerId; kind: string; pos: Vec3 }
  | { type: 'explode'; kind: string; pos: Vec3 }
  /** a grenade knocking against something */
  | { type: 'bounce'; kind: string; pos: Vec3 }
  | { type: 'flash'; id: PlayerId; seconds: number; strength: number }
  | { type: 'loot'; by: PlayerId; health: number }
  | { type: 'thump'; kind: string; pos: Vec3 }
  | { type: 'pickup'; by: PlayerId; kind: string }
  | { type: 'matchEnd' };
