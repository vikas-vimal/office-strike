import { posthog } from './posthog';
import { DEFAULT_DIFFICULTY, difficulties } from '../content/difficulties';
import { maps, PLAY_MAPS } from '../content/maps';
import { PRIMARY_IDS } from '../content/weapons';
import { JoinError } from '../net/clientPeer';
import type { Link } from '../net/clientPeer';
import { createControlsPanel } from './controls/panel';
import { createCopyButton } from './ui/copyButton';
import { createTouchLifecycle, keepAwake } from './device/lifecycle';
import { createPlayGate } from './device/playGate';
import { startGame, type Game } from './game';
import { createPhone } from './phone';
import { createPlayerFields } from './playerFields';
import { createMapPreview, type MapPreview } from './preview/mapPreview';
import { loadAssets, type Assets } from './scene/assets';
import { loadLook } from './scene/look';
import { themeOf } from './scene/world';
import { roomCodeIn } from './roomCode';
import { showReloadNotice, watchGraphics } from './ui/reloadNotice';
import { hostRoom, joinRoom } from './session';
import { deviceMode, saveSettings, settings } from './settings';
import { applyCrosshair, cleanCrosshair, CROSSHAIR_DEFAULT, CROSSHAIR_LIMITS, type Crosshair } from './ui/crosshair';
import { createFullscreen } from './ui/fullscreen';
import { createSlider } from './ui/slider';
import { createTabs } from './ui/tabs';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = byId<HTMLCanvasElement>('view');
const codeInput = byId<HTMLInputElement>('code');
const statuses = document.querySelectorAll<HTMLElement>('[data-form] .status');
const statusOf = (form: string) => document.querySelector<HTMLElement>(`[data-form="${form}"] .status`)!;
/** off while a room is being created or joined */
const busy = [byId<HTMLButtonElement>('create'), byId<HTMLButtonElement>('join'), byId<HTMLSelectElement>('map')];
const gate = createPlayGate(canvas, deviceMode);
/** what a phone's screen is allowed to use for one texture */
const PHONE_TEXTURE = 512;

let game: Game | null = null;
let panel = 'main';

/** Shows one menu page, or none while playing. */
function show(name: string | null): void {
  byId('menu').hidden = name === null;
  if (name !== null) panel = name;
  for (const page of document.querySelectorAll<HTMLElement>('[data-panel]')) page.hidden = page.dataset.panel !== name;
}
const home = () => (game ? 'pause' : 'main');

for (const button of document.querySelectorAll<HTMLElement>('[data-open]')) button.addEventListener('click', () => show(button.dataset.open!));
for (const button of document.querySelectorAll<HTMLElement>('[data-back]')) button.addEventListener('click', () => show(home()));
const player = createPlayerFields(byId<HTMLTemplateElement>('playerFields'), document.querySelectorAll('[data-player-fields]'), localStorage.getItem('fps.name') ?? '');
const fullscreen = createFullscreen(document.querySelectorAll<HTMLElement>('[data-fullscreen]'));
createTabs(byId('playTabs'));

createControlsPanel(byId('keyRows'), byId('keyNote'), byId('keyReset'));

const minutesPicker = byId<HTMLInputElement>('minutes');
createSlider(minutesPicker, byId('minutesChosen'), (minutes) => `${minutes} minutes`);

const mapPicker = byId<HTMLSelectElement>('map');
mapPicker.append(...PLAY_MAPS.map((m) => new Option(m.name ?? m.id, m.id)));

const botPicker = byId<HTMLSelectElement>('bots');
botPicker.append(...difficulties.all().map((d) => new Option(d.name, d.id)), new Option('No bots', ''));
botPicker.value = DEFAULT_DIFFICULTY;

const sensitivity = byId<HTMLInputElement>('sensitivity');
const volume = byId<HTMLInputElement>('volume');
const quality = byId<HTMLSelectElement>('quality');
const frameLimit = byId<HTMLSelectElement>('frameLimit');
sensitivity.value = String(settings.sensitivity);
volume.value = String(settings.volume);
quality.value = settings.quality;
frameLimit.value = String(settings.frameLimit);
const controls = byId<HTMLSelectElement>('controlMode');
const touchSensitivity = byId<HTMLInputElement>('touchSensitivity');
const aimMode = byId<HTMLSelectElement>('aimMode');
controls.value = settings.controls;
touchSensitivity.value = String(settings.touchSensitivity);
aimMode.value = settings.aimHold ? 'hold' : 'tap';
for (const control of [sensitivity, volume, quality, frameLimit, controls, touchSensitivity, aimMode]) {
  control.addEventListener('input', () => {
    Object.assign(settings, {
      sensitivity: Number(sensitivity.value), volume: Number(volume.value), quality: quality.value, frameLimit: Number(frameLimit.value),
      controls: controls.value, touchSensitivity: Number(touchSensitivity.value), aimHold: aimMode.value === 'hold',
    });
    saveSettings();
  });
}
controls.addEventListener('input', () => phone.mode());

// the crosshair page: every change shows in the preview and, from the next frame, in the game
const crossStyle = byId<HTMLSelectElement>('crossStyle');
const crossColor = byId<HTMLInputElement>('crossColor');
const crossLength = byId<HTMLInputElement>('crossLength');
const crossThickness = byId<HTMLInputElement>('crossThickness');
const crossGap = byId<HTMLInputElement>('crossGap');
const crossOutline = byId<HTMLInputElement>('crossOutline');
const crossMoves = byId<HTMLInputElement>('crossMoves');
const crossSizes = [[crossLength, 'length'], [crossThickness, 'thickness'], [crossGap, 'gap']] as const;
function drawPreview(): void {
  applyCrosshair(document.querySelector<HTMLElement>('#crossPreview .crosshair')!, settings.crosshair);
  // a slider the chosen style does not use is switched off, keeping its value
  const { style } = settings.crosshair;
  crossLength.disabled = style === 'dot' || style === 'circle';
  crossGap.disabled = style === 'dot';
}
function fillCrosshair(c: Crosshair): void {
  crossStyle.value = c.style;
  crossColor.value = c.color;
  for (const [input, key] of crossSizes) input.value = String(c[key]);
  crossOutline.checked = c.outline;
  crossMoves.checked = c.moves;
}
// the limits go on first: a value set before them would be cut to the browser's own 0 to 100
for (const [input, key] of crossSizes) [input.min, input.max] = CROSSHAIR_LIMITS[key].map(String) as [string, string];
fillCrosshair(settings.crosshair);
drawPreview();
for (const [input] of crossSizes) createSlider(input, byId(`${input.id}Chosen`), (px) => `${px} px`);
for (const control of [crossStyle, crossColor, crossLength, crossThickness, crossGap, crossOutline, crossMoves]) {
  control.addEventListener('input', () => {
    settings.crosshair = cleanCrosshair({
      style: crossStyle.value, color: crossColor.value, length: Number(crossLength.value), thickness: Number(crossThickness.value),
      gap: Number(crossGap.value), outline: crossOutline.checked, moves: crossMoves.checked,
    });
    drawPreview();
    saveSettings();
  });
}
byId('crossReset').addEventListener('click', () => {
  fillCrosshair(CROSSHAIR_DEFAULT);
  // setting a value fires nothing: this moves the slider readouts, and saves
  for (const [input] of crossSizes) input.dispatchEvent(new Event('input'));
});

codeInput.value = location.pathname.match(/^\/r\/([A-Za-z2-9]{6})$/)?.[1]?.toUpperCase() ?? '';
// a whole invite link may be pasted: keep just its code
codeInput.addEventListener('paste', (e) => {
  e.preventDefault();
  codeInput.value = roomCodeIn(e.clipboardData?.getData('text') ?? '');
});
byId('pasteCode').addEventListener('click', () => {
  void navigator.clipboard.readText().then((text) => { codeInput.value = roomCodeIn(text); }, () => codeInput.focus());
});

// everything a match needs is fetched before joining, so nobody stands in a match while downloading
const loading = (async () => {
  const assets = await loadAssets(
    (fraction) => (byId('loading').textContent = `Loading ${Math.round(fraction * 100)}%`),
    gate.touch() ? PHONE_TEXTURE : undefined,
  );
  byId('loading').textContent = 'Loading maps…';
  await Promise.all(PLAY_MAPS.map((m) => loadLook(themeOf(m).sky)));
  return assets;
})();
loading.catch(() => {
  byId('loading').textContent = '';
  showReloadNotice('Could not load the game files.');
});
watchGraphics(canvas);

// the picked map turns slowly behind the menu until you join
let preview: MapPreview | null = null;
const showPreview = (assets: Assets) => {
  preview ??= createMapPreview(assets, settings.quality);
  preview.show(maps.get(mapPicker.value));
};
void loading.then((assets) => {
  showPreview(assets);
  byId('loading').textContent = '';
});
mapPicker.addEventListener('change', () => preview?.show(maps.get(mapPicker.value)));

const phone = createPhone({ gate, assets: loading, map: () => maps.get(mapPicker.value), inMatch: () => game !== null, show, home });
let lifecycle: ReturnType<typeof createTouchLifecycle> | null = null;

/** the way back in after a call or a switch of app has cost the connection */
let joinedCode = '';
const lost = () => { byId('rejoin').hidden = joinedCode === ''; };
byId('rejoin').addEventListener('click', () => { location.href = `/r/${joinedCode}`; });

async function enter(status: HTMLElement, connect: () => Promise<Link>, waiting: string, entry: { kind: 'create' | 'join'; properties: Record<string, unknown> }): Promise<void> {
  busy.forEach((b) => (b.disabled = true));
  statuses.forEach((other) => (other.textContent = ''));
  status.textContent = waiting;
  localStorage.setItem('fps.name', player.name());
  try {
    const assets = await loading;
    preview?.rest(true); // drawing it would delay the connection
    const link = await connect();
    preview?.stop();
    preview = null;
    // every gun is carried; the first is in hand at the start
    game = await startGame({ link, name: player.name(), primary: PRIMARY_IDS[0]!, assets, canvas, gate, onLost: lost, onOver: () => { posthog.logger.info('match completed', { entry: entry.kind }); posthog.capture('match_completed', { entry: entry.kind, ...entry.properties, touch: gate.touch() }); phone.closeEditor(); } });
    posthog.logger.info('match started', { entry: entry.kind, touch: gate.touch() });
    posthog.capture(entry.kind === 'create' ? 'room_created' : 'room_joined', { ...entry.properties, touch: gate.touch() });
    lifecycle = createTouchLifecycle(gate, game.release);
    if (gate.touch()) keepAwake();
    phone.apply();
    status.textContent = '';
    show('pause');
  } catch (error) {
    console.warn(error);
    posthog.logger.error('room entry failed', { entry: entry.kind, reason: error instanceof JoinError ? 'join_error' : 'start_error' });
    // `code` says which way a join failed, such as a browser hiding its address or not finding the host
    posthog.capture('room_entry_failed', { entry: entry.kind, ...entry.properties, reason: error instanceof JoinError ? 'join_error' : 'start_error', code: error instanceof JoinError ? error.code : undefined });
    status.textContent = error instanceof JoinError ? error.message : 'Could not start the game. Please try again.';
    busy.forEach((b) => (b.disabled = false));
    // the preview was stopped if the room turned out to be full; a failed download is already on screen
    void loading.then(showPreview).catch((failed: unknown) => console.warn(failed));
  } finally {
    preview?.rest(false);
  }
}

byId('create').addEventListener('click', () =>
  enter(statusOf('create'), async () => {
    const minutes = Number(minutesPicker.value);
    const { code, link } = await hostRoom({ mapId: mapPicker.value, minutes, bots: botPicker.value }, () => {
      byId('roomNote').hidden = false;
    });
    byId('room').textContent = `Room ${code}`;
    byId('share').hidden = false;
    byId('invite').textContent = `${location.origin}/r/${code}`;
    byId('hostTip').hidden = false;
    addEventListener('beforeunload', (e) => e.preventDefault());
    return link;
  }, 'Creating room...', { kind: 'create', properties: { map_id: mapPicker.value, minutes: Number(minutesPicker.value), bots: botPicker.value || 'none' } }),
);

byId('join').addEventListener('click', () => {
  const code = codeInput.value.trim().toUpperCase();
  const status = statusOf('join');
  if (!/^[A-Z2-9]{6}$/.test(code)) {
    status.textContent = 'Enter the 6 character room code.';
    return;
  }
  const waiting = gate.touch()
    ? 'Joining. Use the host’s Wi-Fi, and tap Allow if asked about your local network.'
    : 'Joining. Click Allow if your browser asks about your local network.';
  void enter(status, () => joinRoom(code), waiting, { kind: 'join', properties: { room_code: code } }).then(() => {
    if (!game) return;
    joinedCode = code;
    byId('room').textContent = `Room ${code}`;
  });
});

byId('resume').addEventListener('click', () => {
  show(null);
  gate.enter();
  if (gate.touch()) lifecycle?.enter();
  else fullscreen.restore(); // after the mouse: this one needs the click more
});
createCopyButton(byId('share'), () => byId('invite').textContent!);
byId('share').addEventListener('click', () => posthog.capture('invite_link_copied'));
byId('again').addEventListener('click', () => {
  posthog.capture('match_play_again_clicked');
  location.href = '/';
});
byId('leave').addEventListener('click', () => {
  // a thumb can brush a button, and iPhone does not ask before a page is left: so ask here
  const button = byId('leave');
  if (gate.touch() && !button.dataset.sure) {
    button.dataset.sure = 'yes';
    button.textContent = 'Tap again to leave';
    setTimeout(() => { delete button.dataset.sure; button.textContent = 'Leave match'; }, 3000);
    return;
  }
  // leaving the page ends the match; a computer asks the host to confirm first
  posthog.capture('match_left');
  location.href = '/';
});

// Esc releases the mouse, and on a touch screen the pause button does the same: the pause menu opens
gate.onChange((playing) => {
  if (game) show(playing ? null : 'pause');
});
canvas.addEventListener('click', () => {
  if (!game || gate.touch()) return;
  fullscreen.restore();
  if (panel === 'pause') show(null);
});

show('main');
