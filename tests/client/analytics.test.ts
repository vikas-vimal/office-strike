import { describe, expect, it } from 'vitest';
import { posthogOptions } from '../../src/client/posthogOptions';
import { hideRoomCodes } from '../../src/client/privacy';

describe('room codes stay out of analytics', () => {
  it('hides the code in invite and signalling addresses, at any depth and in keys', () => {
    const at = new Date(0);
    const sent = hideRoomCodes({
      timestamp: at,
      properties: { $current_url: 'https://x.app/r/abC234', $pathname: '/r/ABC234', list: ['wss://x.app/api/rooms/ABC234/ws'] },
      $set_once: { $initial_current_url: 'https://x.app/r/ABC234?utm=1' },
      $heatmap_data: { 'https://x.app/r/ABC234': [1] },
    });
    expect(sent).toEqual({
      timestamp: at,
      properties: { $current_url: 'https://x.app/r/:code', $pathname: '/r/:code', list: ['wss://x.app/api/rooms/:code/ws'] },
      $set_once: { $initial_current_url: 'https://x.app/r/:code?utm=1' },
      $heatmap_data: { 'https://x.app/r/:code': [1] },
    });
  });
  it('leaves other addresses and values alone', () => {
    const value = { url: 'https://x.app/reload', path: '/r/toolongpath', n: 3, off: false, none: null };
    expect(hideRoomCodes(value)).toEqual(value);
  });
});

describe('PostHog settings', () => {
  const options = posthogOptions({ host: 'https://us.i.posthog.com', mode: 'production', currentUrl: () => 'https://x.app/r/ABC234' });

  it('cleans every event and log before it leaves', () => {
    const before = options.before_send as (event: unknown) => unknown;
    expect(before({ properties: { $current_url: '/r/ABC234' } })).toEqual({ properties: { $current_url: '/r/:code' } });
    expect(before(null)).toBeNull();
    const log = options.logs!.beforeSend as (record: unknown) => unknown;
    expect(log({ body: 'match started', attributes: { entry: 'join' } })).toEqual({
      body: 'match started',
      attributes: { entry: 'join', 'url.full': 'https://x.app/r/:code' },
    });
  });
  it('collects nothing that reads the screen', () => {
    expect(options).toMatchObject({
      autocapture: false,
      disable_session_recording: true,
      capture_heatmaps: false,
      capture_dead_clicks: false,
      advanced_disable_flags: true,
    });
  });
});
