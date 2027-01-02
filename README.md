# Office Strike

LAN browser FPS. The host's browser runs the match; a Cloudflare Worker serves the page and room codes.

```bash
npm ci
npm run build && npm run signal   # http://localhost:8787
npm test && npm run typecheck
npm run e2e                       # needs: npx playwright install chromium
```

Layout: `src/core` game rules (no DOM or network), `src/content` weapons and maps,
`src/net` WebRTC, `src/host` host game, `src/bots` bot players, `src/client` screen and controls, `signal` room codes.

When a join never links up, the message says which side to fix (`src/net/clientPeer.ts`): this browser gave
the host no local address, the host gave none, or the host's address could not be found on the network. The
first two are a browser told to hide its address, which Brave offers in its settings (WebRTC IP handling
policy); the third is a browser kept off the local network by the system or a firewall. The same word goes
to PostHog as `code` on `room_entry_failed`.

Bots: with a difficulty chosen in Create room, the match is kept at 10 players (`BOT_FILL` in
`src/core/constants.ts`) and a person who joins takes a bot's place. More than 10 people can still join, up
to `MAX_PLAYERS`. A bot gets the same snapshot as a
person and sends the same input, so the game rules do not know which is which. Its walk map is built from
the map's collision boxes, so a new map needs nothing extra.

Add a control: one line in `src/client/controls/actions.ts` (it appears on the Controls page and players
can rebind it), then what it does in `src/client/input.ts`. Saved keys live in the browser (`fps.keys`).
Renaming one: set `formerly` to the old id, so a key the player chose carries over.

Players run by default (forward only) and walk while `walk` is held. Firing shows a player on everyone's
minimap, as a triangle pointing the way they face, for `REVEAL_SEC` (`src/client/reveals.ts`). The name over an enemy comes from `aimTarget.ts`, which
uses the bullet hit shapes and walls, so it never shows a hidden player. Both are worked out on each
player's own machine from what the host already sends.

The crosshair is changed in Settings, on the Crosshair page, and the choice is saved in the browser. Its limits
and default live in `src/client/ui/crosshair.ts`.

Add a weapon: a file in `src/content/weapons` and a line in its `index.ts`, plus its model and hold
pose in `src/client/scene` (`assets.ts`, `viewModel.ts`).

Tune a gun in its own file in `src/content/weapons`. `damage` is one body hit (arms and legs count as
body), `headMultiplier` how many times that a head hit takes, and an optional `falloff` makes the gun weaker
with distance, never below `minDamage` (`src/core/damage.ts`). `recoil.pattern` is the kick of each shot in degrees
as [up, right], `repeatFrom` where a long spray loops, `vary` the random share, and `holdSec`,
`recoverRate` and `resetSec` how the view settles. `zeroM` is the distance at which the bullet meets the
sight line. `sight` is `dot`, `scope` or `iron`, with how far it zooms. How much aiming cuts recoil is one
setting for all guns: `AIMED_RECOIL` in `handling.ts`. Recoil is an offset on the player's own view
(`src/core/recoil.ts`), so a shot always goes to the middle of the screen; bots feel the same kick and
pull back against `recoilControl` of it (`src/content/difficulties`). Where a gun's sights are on its
model, and the red dot sight on it, are its `sight` line in `GUNS` (`src/client/scene/assets.ts`). Add a map: a file in `src/content/maps` and a
line in its `index.ts`.

The menu shows the map picked in Create room. Its camera ring is worked out from the map's boxes
(`src/client/preview/orbit.ts`), so a new map needs nothing extra. Any menu button with
`data-fullscreen` enters and exits fullscreen (`src/client/ui/fullscreen.ts`). Join and Create room are tabs of one
panel: a new tab is one button and one panel in `index.html` (`src/client/ui/tabs.ts`).

Throws: `throwSpeed` (and a grenade's `fuseSec`) is in each thing's own file, and `THROW_GRAVITY`
(`src/core/constants.ts`) is how hard thrown things fall: raise both together to make them quicker without
carrying farther. While a throw is aimed, an arc runs from the right shoulder to the spot where the thing
first lands (`src/client/scene/throwArc.ts`; the shoulder, bow and width are the numbers at the top; only
the end of the arc is the real flight), and a circle lies on the floor or wall there
(`src/client/scene/landingMark.ts`; its size and glow are at the top). A grenade may still bounce on from
the circle before it goes off. The kill list draws the gun or grenade from its model, so a new one needs
no icon.

Two bazookas lie on the map at random spawn points, under a green beam, and show on the minimap as green
diamonds. The first player to walk up to one has it; 45 seconds later another is put somewhere else, so
there are never more than two lying about (`ROCKET_SPOTS` and `ROCKET_WAIT_SEC` in `src/core/constants.ts`).
A player holds one at most, loses it by dying, and never leaves it in a bag. It is taken out like a gun
(5 or B, or its slot in the weapon bar) and Fire sends the rocket, which flies straight to the crosshair,
goes off at the first thing it touches, a player included, and kills within 4 m
(`src/content/grenades/bazooka.ts`). It is not one of the guns or grenades: the match is given it as its
`rocket` (`src/host/game.worker.ts`), and it sits in the hand after the guns. The launcher and the rocket
are built in code (`launcher` and `rocket` in `src/client/scene/assets.ts`). Bots never pick one up.

How a rocket looks is all on the player's own machine. It is drawn leaving the launcher's mouth and moving
smoothly between the host's words, with a flame and a smoke trail (`src/client/scene/rockets.ts`; the
numbers at the top). The launch blast, the trail's puffs and the rocket's larger explosion are in
`src/client/scene/effects.ts`. In the hands the launcher kicks, shows its tube empty, and is put away
after `PUT_AWAY_MS` (`src/client/input.ts`).

Add a throwable (banana, brick, ...): a file in `src/content/throwables` (damage, how many at spawn,
sound, a model or a plain block) and one entry in its `index.ts`. A model goes in `public/assets/models`.
These funny items are switched off for now: `FUNNY_ITEMS` in that `index.ts` brings them back.

The inventory at the bottom of the screen needs nothing for a new gun, grenade or item: it makes a slot for
each weapon and draws its picture from the model (`src/client/ui/silhouette.ts`).

Add a bot difficulty: a file in `src/content/difficulties` (firing range, reaction time, aim error, tactics) and two lines
in its `index.ts`. It appears on the Create room form. Teach bots something new: a file in
`src/bots/behaviours` (`urge` says how much it wants to act, `act` says what to do) and one entry in its
`index.ts`. A new grenade is thrown by bots as it is; list it in `src/bots/grenadeSense.ts` to give it its
own throwing range or to make bots run from it.

`fireRange` is how close an enemy must be before a bot shoots; a bot that starts with a scoped gun shoots
`scopeReach` times as far with it (3 in 10 bots, see `crew.ts`). Past that the bot walks up, and for `answerSec` after being hit it shoots back from any distance.

Give a gun its own reload: a file in `src/content/reloads` and one entry in its `index.ts`. It is plain
data (`types.ts`): where the gun, its parts and both hands are at moments from 0 to 1, and which sounds
play. Sounds are short mono recordings in `public/assets/sounds/reload`, named for the move they go with
(add the licence to `public/assets/LICENSES.md`). The clip is stretched over the weapon's `reloadSec`, so it always ends when the gun can fire again. A gun
without one gets `plain.ts` in the game, but `tests/client/reload.test.ts` fails until it has its own, or
if it names a part that the gun's GLB does not have.

Sounds: `src/content/sounds` says which recording plays for what, and `src/client/sound` plays it (distance,
duller and later when far, stereo side, never the same take twice, at most 32 at once). Files are in
`public/assets/sounds`; credit every new one in `public/assets/LICENSES.md` (CC0 only so far).

- New gun: `gun(id, nearTakes, farTakes, gain)` in `guns.ts`. Without it the gun sounds like the rifle.
- New ground: one line in `steps.ts`, then `surface: '<name>'` in the map file. Default is concrete.
- Better take: replace the file under the same name, or change the number of takes.

`tests/client/sound.test.ts` fails on a missing, unused or uncredited file, and when all sounds pass 1.5 MB.

Add an object (car, barrel, ...): put `<id>.glb` in `public/assets/models` (metres, long side on x, base
at y=0, centred), add one line with its collision shape in `src/content/props.ts`, then place it in a map
with `b.prop(id, x, z, turn)`. Credit it in `public/assets/LICENSES.md`.

Play a new animation: add its name to `src/client/scene/clips.ts`, put the full `animations.glb` back,
then run the asset step below.

Two laptops on one Wi-Fi (not tested yet): `npm run signal -- --ip 0.0.0.0`, then both open
`http://<host-laptop-ip>:8787`.

## Phones

A touch screen gets on-screen controls and a landscape layout (`src/styles/touch.css`); Settings > Controls
overrides the guess. Keys and screen buttons drive the same actions in `src/client/input.ts`, so the host and
the game rules do not know which a player uses. Whether the game is being played is asked of one switch,
`src/client/device/playGate.ts`: pointer lock on a computer, a plain on/off on a phone (iPhone has no pointer
lock). Never call pointer lock anywhere else.

- New button: one entry in `src/client/touch/buttons.ts`, its drawing in `icons.ts`, its spot in `touch.css`.
- New movable HUD part: one entry in `src/client/hudLayout/items.ts`. Players' layouts are kept in the browser
  (`fps.hud`), as shares of the safe screen, so they survive another screen size.
- Install popup: `src/client/install` (`platform.ts` names the browser, `steps.ts` what to tell its user).
  The installed app opens at the front page, so a room code is copied and pasted.
- Phones load model textures at half size (`PHONE_TEXTURE` in `menu.ts`): iPhone closes a tab that uses
  too much memory. A new model needs nothing.
- A phone host must keep the game open. The room waits 3 minutes for a host who steps away to share the code.

Test on a real phone before trusting a change: the browser tests emulate the screen and fingers, not the
phone's memory, speed, notch or install steps.

## Keeping assets small

Run this after you add or change a model or an animation, then commit the files it rewrote:

```bash
npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 sharp
node scripts/slim-assets.mjs
npm ci    # puts node_modules back as package-lock.json has it
```

It cuts `animations.glb` down to the clips the game plays, shrinks textures over the budget in
`scripts/asset-budgets.ts`, and replaces "transmission" glass, which makes the whole scene be drawn a
second time. `tests/assets.test.ts` fails if a file breaks these rules.

### Adding a vehicle

1. Download the `.glb`, check that its licence allows reuse, and name it after its new id.
2. Add the id with its real length to `scripts/vehicle-imports.ts`, then run
   `node scripts/import-vehicle.mjs <download folder> <id>` (same packages as above).
3. Add the id to the list in `scripts/bake-solids.mjs` and run it. This makes its walking and bullet boxes.
4. Add `vehicle('<id>')` to `src/content/props.ts`, place it in a map, and credit the author in
   `public/assets/LICENSES.md` and on the Credits page.

## Hosting on Vercel

The site is static. `api/server.ts` serves room codes over WebSockets and needs Redis (`REDIS_URL`).
Deploy with `vercel --prod`. A preview deployment keeps its room codes apart from the live site's.
Add `?fx=off` to the address to leave out the extra picture effects, to compare. `signal/worker.ts` stays as the Cloudflare version and for local `npm run signal`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Code: MIT (see `LICENSE`). Models, textures and skies in `public/assets` keep their own licenses,
listed in `public/assets/LICENSES.md`.
