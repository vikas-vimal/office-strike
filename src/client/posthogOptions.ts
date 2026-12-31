import type { PostHogConfig } from 'posthog-js';
import { hideRoomCodes } from './privacy';

interface Setup {
  host: string | undefined;
  mode: string;
  /** read when a log is sent: the SDK would otherwise add the address as it is */
  currentUrl: () => string;
}

export function posthogOptions({ host, mode, currentUrl }: Setup): Partial<PostHogConfig> {
  return {
    api_host: host || undefined,
    defaults: '2025-05-24',
    // Autocapture uncaught errors (window.onerror / unhandledrejection) as $exception events
    capture_exceptions: true,
    // Only what the game itself reports: these read button text or the screen, which show the room code,
    // and cost frames during a match
    autocapture: false,
    disable_session_recording: true,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    // no feature flags here, and that request carries the first address a player opened
    advanced_disable_flags: true,
    before_send: (event) => event && hideRoomCodes(event),
    // Structured logs sent via posthog.logger only; console output is not captured
    logs: {
      serviceName: 'office-strike-web',
      environment: mode,
      beforeSend: (log) => hideRoomCodes({ ...log, attributes: { ...log.attributes, 'url.full': currentUrl() } }),
    },
  };
}
