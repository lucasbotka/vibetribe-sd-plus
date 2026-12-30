import type {
  AuthState,
  ExtraView,
  ForecastView,
  LimitsStore,
  SessionView,
  WindowId,
  WindowView,
} from "@vibetribe/core";

export type Health = "ok" | "stale" | "missing";

export interface SourceHealth {
  health: Health;
  lastAt: number | null;
  error: string | null;
}

export interface RecentEvent {
  at: number;
  host: string;
  sessionId: string;
  name: string;
}

/** What the hub knows at one moment: the deck draws it, /debug and /debug/state.json show it. */
export interface HubState {
  now: number;
  sessions: SessionView[];
  /** Code sessions pinned in Claude Desktop: Desktop ids (`local_…`) in sidebar order. */
  pins: string[];
  limits: {
    fiveHour: WindowView | null;
    sevenDay: WindowView | null;
    noWindow: WindowId[];
    extra: ExtraView | null;
    auth: AuthState;
    /** When the login itself runs out (ms epoch); null: unknown. */
    loginExpiresAt: number | null;
    /** Where the current speed leads, per window; null where `LimitsStore.forecast` has none. */
    forecast: { fiveHour: ForecastView | null; sevenDay: ForecastView | null };
  };
  sources: Record<string, SourceHealth>;
  recent: RecentEvent[];
  invalidEnvelopes: number;
}

/** The limits part of the state, as the store sees it at `now`. */
export function limitsState(limits: LimitsStore, now: number): HubState["limits"] {
  return {
    fiveHour: limits.window("five_hour", now),
    sevenDay: limits.window("seven_day", now),
    noWindow: limits.noWindow(now),
    extra: limits.extra(now),
    auth: limits.auth,
    loginExpiresAt: limits.loginExpiresAt,
    forecast: {
      fiveHour: limits.forecast("five_hour", now),
      sevenDay: limits.forecast("seven_day", now),
    },
  };
}
