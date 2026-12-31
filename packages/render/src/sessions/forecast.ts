import { type ForecastView, WINDOW_MS, type WindowView } from "@vibetribe/core";
import { formatClock } from "../format";
import { isLoginNote } from "./labels";
import type { ForecastStrip, GraphPoint, LimitTile } from "./model";

const clamp = (v: number, hi: number): number => Math.min(hi, Math.max(0, v));

/** Places along the window come in steps of 1/200 of its length, 0.88 px of the graph. */
const STEPS = 200;

function weekday(ms: number, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone }).format(ms);
}

/** "24 %/h" for the 5-hour window, "19 %/day" for the week; "<1" for a speed that rounds to 0. */
function speedText(ratePerHour: number, week: boolean): string {
  const rate = week ? ratePerHour * 24 : ratePerHour;
  const whole = Math.round(rate);
  return `${rate > 0 && whole === 0 ? "<1" : whole} ${week ? "%/day" : "%/h"}`;
}

function statementOf(
  w: WindowView,
  f: ForecastView,
  week: boolean,
  timeZone?: string,
): string | null {
  if (w.usedPct >= 100) return "Used up";
  if (f.outAt !== null) {
    const clock = formatClock(f.outAt, timeZone);
    return week ? `${weekday(f.outAt, timeZone)} ${clock}` : `Out ${clock}`;
  }
  return f.endPct === null ? null : "Lasts";
}

/**
 * The forecast strip of one window. `limit` is the limit tile of the same window (`limitTile`
 * with the same `w`): its label, note, level and dimming carry over, so both views say the same.
 * `f` is the window's forecast from the hub state, null where the window has none. Places along
 * the window are rounded to steps and the projected use to a whole percent, so a repeat of an
 * unchanged reading gives an equal model until something visible moves.
 */
export function forecastStrip(
  limit: LimitTile,
  w: WindowView | null,
  f: ForecastView | null,
  timeZone?: string,
): ForecastStrip {
  const note = limit.note ?? null;
  const strip: ForecastStrip = {
    kind: "forecast",
    label: limit.label,
    note,
    stale: limit.stale ?? false,
    level: limit.level ?? "neutral",
    statement: null,
    speed: null,
    curve: [],
    end: null,
    outFrom: null,
  };
  if (!w || !f || w.resetsAt === null) return strip;

  const week = limit.label === "Week";
  const length = WINDOW_MS[week ? "seven_day" : "five_hour"];
  const start = w.resetsAt - length;
  const at = (ms: number): number => Math.round(clamp((ms - start) / length, 1) * STEPS) / STEPS;
  const curve: GraphPoint[] = [{ t: 0, pct: 0 }];
  const add = (ms: number, usedPct: number): void => {
    const point = { t: at(ms), pct: clamp(usedPct, 100) };
    const last = curve.at(-1);
    if (last?.t !== point.t || last.pct !== point.pct) curve.push(point);
  };
  for (const p of f.points) {
    add(p.at, p.usedPct);
    add(p.lastAt, p.usedPct);
  }
  add(f.asOf, w.usedPct);
  strip.curve = curve;
  if (f.ratePerHour !== null) strip.speed = speedText(f.ratePerHour, week);
  if (strip.stale || (note !== null && !isLoginNote(note))) return strip;

  strip.statement = statementOf(w, f, week, timeZone);
  if (f.outAt !== null) strip.outFrom = at(f.outAt);
  if (w.usedPct < 100) {
    if (f.outAt !== null) strip.end = { t: at(f.outAt), pct: 100 };
    else if (f.endPct !== null) strip.end = { t: 1, pct: Math.round(clamp(f.endPct, 100)) };
  }
  return strip;
}
