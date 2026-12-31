export const TICK_HZ = 60;
export const SNAPSHOT_EVERY_TICKS = 2;
export const MAX_PLAYERS = 16;
/** with bots on, they fill the match up to this many; a person joining takes a bot's place */
export const BOT_FILL = 10;
export const MAX_HEALTH = 100;
/** health in a dead player's bag, given to whoever loots it */
export const LOOT_HEALTH = 40;
export const RESPAWN_SEC = 5;
/** between two grenade throws by one player, of any kind */
export const THROW_WAIT_SEC = 2;
/** between two thrown items (banana, brick and so on) */
export const ITEM_WAIT_SEC = 1;
/** most items one player can carry, of any mix */
export const MAX_ITEMS = 5;
export const MATCH_SEC = 900;
export const MAX_REWIND_MS = 100;
export const GRAVITY = 9.81;
/** thrown things fall harder than that: they cross the air faster without carrying too far */
export const THROW_GRAVITY = 1.31 * GRAVITY;
export const SPEED = { walk: 3, sprint: 9, crouch: 1.5, prone: 0.8 };
/** what is left of sprint speed while the player also fires or aims; 1 is no slow-down. With both, the slower one counts */
export const SPRINT_SLOW = { fire: 1, aim: 0.4 };
/** a player counts as firing this long after the trigger, so taps and bursts do not make the speed jump */
export const FIRING_HOLD_SEC = 0.35;
export const HEIGHT = { stand: 1.8, crouch: 1.2, prone: 0.7 };
export const EYE = { stand: 1.6, crouch: 1.05, prone: 0.4 };
/** a lying body: heights are above the feet point (under the head), the other lengths are metres behind it */
export const PRONE = { headY: 0.3, bodyY: 0.25, bodyRadius: 0.25, bodyFrom: 0.35, bodyTo: 1.55, chest: 0.9 };
export const PLAYER_RADIUS = 0.35;
export const HEAD_RADIUS = 0.18;
export const JUMP_SPEED = 4.5; // about a metre high
