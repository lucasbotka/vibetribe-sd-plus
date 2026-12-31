import { SAME_RESET_MS, sameReset, WINDOW_MS, type WindowId } from "./window";

/** One percentage of a window and the time over which it was read. */
export interface TrailPoint {
  /** when the percentage was first read, ms epoch */
  at: number;
  /** when it was last read, never before `at` */
  lastAt: number;
  /** whole percent, 0 to 100 */
  usedPct: number;
}

/** The percentages read in one window, oldest first; no point begins before the one ahead of it ends. */
export interface WindowTrail {
  /** the reset time the points belong to, ms epoch */
  resetsAt: number;
  points: TrailPoint[];
}

/** The trails as plain data, for saving; a window without a trail is absent. */
export type SavedTrail = Partial<Record<WindowId, WindowTrail>>;

/** The speed is the rise over this time before the last reading. */
export const FORECAST_SPAN_MS: Record<WindowId, number> = {
  five_hour: 30 * 60_000,
  seven_day: 86_400_000,
};
/** A window younger than this has no speed: part of a first working day is no daily one. */
export const FORECAST_MIN_AGE_MS: Record<WindowId, number> = {
  five_hour: 15 * 60_000,
  seven_day: 86_400_000,
};
/** Whole percentages give about 100 points per window; the bound holds if the use ever goes up and down. */
export const MAX_TRAIL_POINTS = 500;

export interface ForecastView {
  /** time of the reading the forecast is computed from, ms epoch */
  asOf: number;
  /** percent of the limit per hour, never negative; null: the window is younger than FORECAST_MIN_AGE_MS */
  ratePerHour: number | null;
  /** when the limit is used up, if that is before the reset (`asOf` at 100 %); null: it lasts, or no speed yet */
  outAt: number | null;
  /** projected use at the reset, 0 to 100 (100 whenever `outAt` is set); null: no speed yet */
  endPct: number | null;
  /** the trail of this window up to `asOf`, oldest first; no point is read later than `asOf` */
  points: TrailPoint[];
}

const WINDOW_IDS = Object.keys(WINDOW_MS) as WindowId[];
const clampPct = (n: number): number => Math.min(100, Math.max(0, n));
const copy = (points: TrailPoint[]): TrailPoint[] => points.map((p) => ({ ...p }));

function validPoints(points: TrailPoint[], now: number): TrailPoint[] {
  const out: TrailPoint[] = [];
  let last = Number.NEGATIVE_INFINITY;
  for (const { at, lastAt, usedPct } of points) {
    if (!Number.isFinite(at) || !Number.isFinite(lastAt) || at < last || lastAt < at) continue;
    if (!Number.isFinite(usedPct) || usedPct < 0 || usedPct > 100 || at > now) continue;
    out.push({ at, lastAt: Math.min(lastAt, now), usedPct: Math.round(usedPct) });
    last = lastAt;
  }
  return out.slice(-MAX_TRAIL_POINTS);
}

/** Per window, the percentages read since the window began, each with its first and last reading. */
export class UsageTrail {
  readonly #windows = new Map<WindowId, WindowTrail>();

  /**
   * One accepted reading. A later reset time starts a new trail, none ends it, and an earlier one
   * (a stale cache) changes nothing. The same whole percent as the last point moves that point's
   * last reading; a reading older than it adds nothing.
   */
  note(id: WindowId, input: { usedPct: number; resetsAt: number | null }, at: number): void {
    if (input.resetsAt === null) {
      this.#windows.delete(id);
      return;
    }
    const point = { at, lastAt: at, usedPct: Math.round(clampPct(input.usedPct)) };
    const trail = this.#windows.get(id);
    if (!trail || !sameReset(trail.resetsAt, input.resetsAt)) {
      if (!trail || input.resetsAt > trail.resetsAt)
        this.#windows.set(id, { resetsAt: input.resetsAt, points: [point] });
      return;
    }
    const last = trail.points.at(-1);
    if (last && at < last.lastAt) return;
    if (last?.usedPct === point.usedPct) {
      last.lastAt = at;
      return;
    }
    trail.points.push(point);
    if (trail.points.length > MAX_TRAIL_POINTS) trail.points.shift();
  }

  /** The points of the window that resets at `resetsAt`; none while the trail is of another window. */
  points(id: WindowId, resetsAt: number): TrailPoint[] {
    const trail = this.#windows.get(id);
    return trail && sameReset(trail.resetsAt, resetsAt) ? copy(trail.points) : [];
  }

  saved(): SavedTrail {
    const out: SavedTrail = {};
    for (const [id, t] of this.#windows) out[id] = { resetsAt: t.resetsAt, points: copy(t.points) };
    return out;
  }

  /**
   * Replaces the trails by saved ones; call it before the first reading. A window is dropped
   * whose reset time is not after `now` or further ahead of it than the window is long. So is a
   * point that is not finite, ends before it begins, begins before the one ahead of it ends, was
   * first read after `now` or lies outside 0 to 100. A last reading after `now` becomes `now`,
   * a percentage its whole percent.
   */
  restore(saved: SavedTrail, now: number): void {
    this.#windows.clear();
    for (const id of WINDOW_IDS) {
      const t = saved[id];
      if (!t || !Number.isFinite(t.resetsAt) || t.resetsAt <= now) continue;
      if (t.resetsAt - now > WINDOW_MS[id] + SAME_RESET_MS) continue;
      this.#windows.set(id, { resetsAt: t.resetsAt, points: validPoints(t.points, now) });
    }
  }
}

/**
 * The use at `t` as the trail tells it: a point's percentage from its first to its last reading
 * and after the newest point, an even rise between two points. Null before the first point.
 */
function useAt(points: TrailPoint[], t: number): number | null {
  const i = points.findLastIndex((p) => p.at <= t);
  const p = points[i];
  if (!p) return null;
  const next = points[i + 1];
  if (!next || t <= p.lastAt) return p.usedPct;
  return p.usedPct + ((next.usedPct - p.usedPct) * (t - p.lastAt)) / (next.at - p.lastAt);
}

/**
 * What the speed at the last reading leads to. `reading` is a window's last accepted reading
 * with its reset time still ahead, `trail` the points of the same window. The rise over the span
 * is counted from the reading's whole percent, as the trail holds them: a fraction is no rise.
 */
export function forecastOf(
  id: WindowId,
  reading: { usedPct: number; resetsAt: number; receivedAt: number },
  trail: TrailPoint[],
): ForecastView {
  const { resetsAt, receivedAt: asOf } = reading;
  const used = clampPct(reading.usedPct);
  const points = trail
    .filter((p) => p.at <= asOf)
    .map((p) => ({ ...p, lastAt: Math.min(p.lastAt, asOf) }));
  const span = FORECAST_SPAN_MS[id];
  const age = asOf - (resetsAt - WINDOW_MS[id]);
  let speed: number | null = null;
  if (age >= FORECAST_MIN_AGE_MS[id]) {
    const base = useAt(points, asOf - span);
    speed = base === null ? used / age : Math.max(0, (Math.round(used) - base) / span);
  }
  const ratePerHour = speed === null ? null : speed * 3_600_000;

  if (used >= 100) return { asOf, ratePerHour, outAt: asOf, endPct: 100, points };
  if (speed === null) return { asOf, ratePerHour, outAt: null, endPct: null, points };
  const out = speed > 0 ? asOf + (100 - used) / speed : Number.POSITIVE_INFINITY;
  if (out < resetsAt) return { asOf, ratePerHour, outAt: Math.round(out), endPct: 100, points };
  const endPct = Math.min(100, used + speed * Math.max(0, resetsAt - asOf));
  return { asOf, ratePerHour, outAt: null, endPct, points };
}
