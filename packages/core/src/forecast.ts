import { sameReset, WINDOW_MS, type WindowId } from "./window";

export interface TrailPoint {
  /** ms epoch */
  at: number;
  usedPct: number;
}

/** The readings of one window at which the percentage changed, oldest first. */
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
/** A window this young has no speed yet, unless an older trail gives one. */
export const FORECAST_MIN_AGE_MS = 15 * 60_000;
/** Whole percentages give about 100 points per window; the bound holds if a source ever sends fractions. */
export const MAX_TRAIL_POINTS = 500;

export interface ForecastView {
  /** time of the reading the forecast is computed from, ms epoch */
  asOf: number;
  /** percent of the limit per hour, never negative; null: no speed yet (FORECAST_MIN_AGE_MS) */
  ratePerHour: number | null;
  /** when the limit is used up, if that is before the reset (`asOf` at 100 %); null: it lasts, or no speed yet */
  outAt: number | null;
  /** projected use at the reset, 0 to 100 (100 whenever `outAt` is set); null: no speed yet */
  endPct: number | null;
  /** the trail of this window up to `asOf`, oldest first */
  points: TrailPoint[];
}

const WINDOW_IDS = Object.keys(WINDOW_MS) as WindowId[];
const clampPct = (n: number): number => Math.min(100, Math.max(0, n));
const copy = (points: TrailPoint[]): TrailPoint[] => points.map((p) => ({ ...p }));

function validPoints(points: TrailPoint[]): TrailPoint[] {
  const out: TrailPoint[] = [];
  let last = Number.NEGATIVE_INFINITY;
  for (const { at, usedPct } of points) {
    if (!Number.isFinite(at) || at < last) continue;
    if (!Number.isFinite(usedPct) || usedPct < 0 || usedPct > 100) continue;
    out.push({ at, usedPct });
    last = at;
  }
  return out.slice(-MAX_TRAIL_POINTS);
}

/** Per window, the readings at which the percentage changed since the window began. */
export class UsageTrail {
  readonly #windows = new Map<WindowId, WindowTrail>();

  /**
   * One accepted reading. Another reset time starts a new trail, none ends it; an unchanged
   * percentage and a reading older than the last point add nothing.
   */
  note(id: WindowId, input: { usedPct: number; resetsAt: number | null }, at: number): void {
    if (input.resetsAt === null) {
      this.#windows.delete(id);
      return;
    }
    const point = { at, usedPct: clampPct(input.usedPct) };
    const trail = this.#windows.get(id);
    if (!trail || !sameReset(trail.resetsAt, input.resetsAt)) {
      this.#windows.set(id, { resetsAt: input.resetsAt, points: [point] });
      return;
    }
    const last = trail.points.at(-1);
    if (last && (at < last.at || last.usedPct === point.usedPct)) return;
    trail.points.push(point);
    if (trail.points.length > MAX_TRAIL_POINTS) trail.points.shift();
  }

  points(id: WindowId): TrailPoint[] {
    return copy(this.#windows.get(id)?.points ?? []);
  }

  saved(): SavedTrail {
    const out: SavedTrail = {};
    for (const [id, t] of this.#windows) out[id] = { resetsAt: t.resetsAt, points: copy(t.points) };
    return out;
  }

  /**
   * Replaces the trails by saved ones; call it before the first reading. A window whose reset
   * time is not after `now` is dropped, and so is a point that is not finite, goes back in time
   * or lies outside 0 to 100.
   */
  restore(saved: SavedTrail, now: number): void {
    this.#windows.clear();
    for (const id of WINDOW_IDS) {
      const t = saved[id];
      if (!t || !Number.isFinite(t.resetsAt) || t.resetsAt <= now) continue;
      this.#windows.set(id, { resetsAt: t.resetsAt, points: validPoints(t.points) });
    }
  }
}

/**
 * What the speed at the last reading leads to. `reading` is a window's last accepted reading
 * with its reset time still ahead, `trail` the points of the same window.
 */
export function forecastOf(
  id: WindowId,
  reading: { usedPct: number; resetsAt: number; receivedAt: number },
  trail: TrailPoint[],
): ForecastView {
  const { resetsAt, receivedAt: asOf } = reading;
  const used = clampPct(reading.usedPct);
  const points = trail.filter((p) => p.at <= asOf);
  const span = FORECAST_SPAN_MS[id];
  const base = points.findLast((p) => p.at <= asOf - span);
  const age = asOf - (resetsAt - WINDOW_MS[id]);
  let speed: number | null = null;
  if (base) speed = Math.max(0, (used - base.usedPct) / span);
  else if (age >= FORECAST_MIN_AGE_MS) speed = used / age;
  const ratePerHour = speed === null ? null : speed * 3_600_000;

  if (used >= 100) return { asOf, ratePerHour, outAt: asOf, endPct: 100, points };
  if (speed === null) return { asOf, ratePerHour, outAt: null, endPct: null, points };
  const out = speed > 0 ? asOf + (100 - used) / speed : Number.POSITIVE_INFINITY;
  if (out < resetsAt) return { asOf, ratePerHour, outAt: Math.round(out), endPct: 100, points };
  const endPct = Math.min(100, used + speed * Math.max(0, resetsAt - asOf));
  return { asOf, ratePerHour, outAt: null, endPct, points };
}
