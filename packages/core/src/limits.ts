import { type ForecastView, forecastOf, type SavedTrail, UsageTrail } from "./forecast";
import { sameReset, WINDOW_MS, type WindowId } from "./window";

export type LimitLevel = "neutral" | "amber" | "red";

export interface WindowInput {
  usedPct: number;
  /** ms epoch */
  resetsAt: number | null;
}

export const EXTRA_INACTIVE = ["no_credit", "limit_reached", "disabled", "other"] as const;
/** Why extra usage is not active; absent while it is enabled (or for old caches). */
export type ExtraInactive = (typeof EXTRA_INACTIVE)[number];

/** "expired": the login is missing or was rejected; the limit tiles ask to sign in. */
export type AuthState = "ok" | "expired";

export interface ExtraInput {
  enabled: boolean;
  usedCredits: number;
  monthlyLimit: number | null;
  currency: string;
  inactive?: ExtraInactive;
}

export interface EndpointInput {
  /** For both windows: null means the endpoint reports no such window; undefined, that it says nothing. */
  fiveHour?: WindowInput | null;
  sevenDay?: WindowInput | null;
  extra?: ExtraInput | null;
}

export interface StatuslineInput {
  fiveHour?: WindowInput;
  sevenDay?: WindowInput;
}

export interface WindowView {
  id: WindowId;
  usedPct: number;
  resetsAt: number | null;
  pacePct: number | null;
  aheadOfPlan: boolean;
  level: LimitLevel;
  stale: boolean;
  receivedAt: number;
  rolledOver: boolean;
}

export interface ExtraView extends ExtraInput {
  stale: boolean;
  receivedAt: number;
}

/** How long before the login runs out the limit keys start to warn. */
export const LOGIN_WARN_MS = 3 * 86_400_000;

/**
 * Time left on the login (Claude Code's refresh token) while it is inside the warning window;
 * null without an expiry, before the window or once it has passed (the deck then asks to sign in).
 */
export function loginLeft(loginExpiresAt: number | null, now: number): number | null {
  if (loginExpiresAt === null) return null;
  const left = loginExpiresAt - now;
  return left > 0 && left <= LOGIN_WARN_MS ? left : null;
}

const WINDOW_STALE_MS = 15 * 60_000;
const EXTRA_STALE_MS = 10 * 60_000;
const AHEAD_MARGIN_PCT = 10;

interface Reading extends WindowInput {
  receivedAt: number;
  /** set when the reading was synthesized because the statusline stopped reporting a reset window */
  rolledOver: boolean;
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

export function levelOf(pct: number): LimitLevel {
  if (pct >= 85) return "red";
  if (pct >= 60) return "amber";
  return "neutral";
}

const sameReading = (a: WindowInput, b: WindowInput | undefined): boolean =>
  b !== undefined && a.usedPct === b.usedPct && sameReset(a.resetsAt, b.resetsAt);

/** An idle terminal session re-sends its last values with every redraw; `old` already knows better. */
function isOutdated(input: WindowInput, old: Reading, at: number): boolean {
  if (input.resetsAt === null || old.resetsAt === null) return false;
  if (!sameReset(input.resetsAt, old.resetsAt)) return input.resetsAt < old.resetsAt;
  const current = old.resetsAt > at && at - old.receivedAt <= WINDOW_STALE_MS;
  return current && input.usedPct < old.usedPct;
}

export class LimitsStore {
  readonly #windows = new Map<WindowId, Reading>();
  /** When the endpoint last reported each absent window; never a window that has a reading. */
  readonly #noWindow = new Map<WindowId, number>();
  /** The last statusline of each session, by session id. */
  readonly #statuslines = new Map<string, StatuslineInput>();
  readonly #trail = new UsageTrail();
  #extra: (ExtraInput & { receivedAt: number }) | null = null;
  #auth: AuthState = "ok";
  #loginExpiresAt: number | null = null;

  get auth(): AuthState {
    return this.#auth;
  }

  /** When the login itself runs out (ms epoch), as the credentials file says; null: unknown. */
  get loginExpiresAt(): number | null {
    return this.#loginExpiresAt;
  }

  setLoginExpiresAt(at: number | null): void {
    this.#loginExpiresAt = at;
  }

  setAuthExpired(): void {
    this.#auth = "expired";
  }

  ingestEndpoint(input: EndpointInput, at: number): void {
    this.#auth = "ok";
    this.#ingestEndpointWindow("five_hour", input.fiveHour, at);
    this.#ingestEndpointWindow("seven_day", input.sevenDay, at);
    if (input.extra) this.#extra = { ...input.extra, receivedAt: at };
  }

  /** An unchanged repeat of the session's last values is no news: it only keeps an equal reading fresh. */
  ingestStatusline(input: StatuslineInput, at: number, sessionId: string): void {
    const last = this.#statuslines.get(sessionId);
    this.#statuslines.set(sessionId, input);
    this.#ingestStatuslineWindow("five_hour", input.fiveHour, last?.fiveHour, at);
    this.#ingestStatuslineWindow("seven_day", input.sevenDay, last?.sevenDay, at);
  }

  /** Forgets the statuslines of all other sessions; the host calls it regularly. */
  keepStatuslines(sessionIds: ReadonlySet<string>): void {
    for (const id of this.#statuslines.keys())
      if (!sessionIds.has(id)) this.#statuslines.delete(id);
  }

  window(id: WindowId, now: number): WindowView | null {
    const r = this.#windows.get(id);
    if (!r) return null;
    const rolledOver = r.rolledOver || (r.resetsAt !== null && now >= r.resetsAt);
    const usedPct = rolledOver ? 0 : clamp(r.usedPct, 0, 100);
    const resetsAt = rolledOver ? null : r.resetsAt;
    const len = WINDOW_MS[id];
    const pacePct =
      resetsAt === null ? null : clamp(((now - (resetsAt - len)) / len) * 100, 0, 100);
    return {
      id,
      usedPct,
      resetsAt,
      pacePct,
      aheadOfPlan: pacePct !== null && usedPct > pacePct + AHEAD_MARGIN_PCT,
      level: levelOf(usedPct),
      stale: now - r.receivedAt > WINDOW_STALE_MS,
      receivedAt: r.receivedAt,
      rolledOver,
    };
  }

  /**
   * Where the speed at the window's last reading leads. It changes only with a reading, never
   * with `now` alone; null without a reading or a reset time and once the window has ended.
   */
  forecast(id: WindowId, now: number): ForecastView | null {
    const r = this.#windows.get(id);
    if (!r || r.resetsAt === null || now >= r.resetsAt) return null;
    return forecastOf(id, { ...r, resetsAt: r.resetsAt }, this.#trail.points(id, r.resetsAt));
  }

  /** The trails of both windows as plain data, for saving. */
  trail(): SavedTrail {
    return this.#trail.saved();
  }

  /** Takes a saved trail; call it before the first reading (`UsageTrail.restore`). */
  restoreTrail(saved: SavedTrail, now: number): void {
    this.#trail.restore(saved, now);
  }

  /** The windows the endpoint reported as absent; a stale report no longer counts. */
  noWindow(now: number): WindowId[] {
    return [...this.#noWindow].filter(([, at]) => now - at <= WINDOW_STALE_MS).map(([id]) => id);
  }

  extra(now: number): ExtraView | null {
    if (!this.#extra) return null;
    return { ...this.#extra, stale: now - this.#extra.receivedAt > EXTRA_STALE_MS };
  }

  /** A null only replaces a stale reading: a fresh one may come from a statusline that still reports it. */
  #ingestEndpointWindow(id: WindowId, input: WindowInput | null | undefined, at: number): void {
    if (input) {
      this.#put(id, input, at);
      return;
    }
    if (input === undefined) {
      this.#noWindow.delete(id);
      return;
    }
    const old = this.#windows.get(id);
    if (old && at - old.receivedAt <= WINDOW_STALE_MS) return;
    this.#windows.delete(id);
    this.#noWindow.set(id, at);
  }

  #ingestStatuslineWindow(
    id: WindowId,
    input: WindowInput | undefined,
    last: WindowInput | undefined,
    at: number,
  ): void {
    const old = this.#windows.get(id);
    if (input) {
      if (sameReading(input, last) && !sameReading(input, old)) return;
      if (!old || !isOutdated(input, old, at)) this.#put(id, input, at);
      return;
    }
    if (old && old.resetsAt !== null && old.resetsAt <= at)
      this.#put(id, { usedPct: 0, resetsAt: null }, at, true);
  }

  #put(id: WindowId, input: WindowInput, at: number, rolledOver = false): void {
    const old = this.#windows.get(id);
    if (old && old.receivedAt > at) return;
    this.#noWindow.delete(id);
    this.#windows.set(id, { ...input, receivedAt: at, rolledOver });
    this.#trail.note(id, input, at);
  }
}
