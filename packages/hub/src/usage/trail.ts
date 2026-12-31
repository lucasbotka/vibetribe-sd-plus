import type { SavedTrail, TrailPoint, WindowTrail } from "@vibetribe/core";
import { isFiniteNumber, isObj } from "@vibetribe/protocol";
import { type KeepOptions, keepFile } from "../keep-file";

/** File format version 1: times and percentages only. */
export function serializeUsageTrail(trail: SavedTrail): string {
  return JSON.stringify({ v: 1, windows: trail });
}

/**
 * Repeats of a reading move a point's last reading up to once a second; the file follows that in
 * steps of this length. A new point or another reset time is written at once.
 */
const TRAIL_SAVE_STEP_MS = 15 * 60_000;

function parsePoint(p: unknown): TrailPoint[] {
  if (!isObj(p) || !isFiniteNumber(p.at) || !isFiniteNumber(p.usedPct)) return [];
  if (!isFiniteNumber(p.lastAt) || p.lastAt < p.at) return [];
  return [{ at: p.at, lastAt: p.lastAt, usedPct: p.usedPct }];
}

function parseWindow(raw: unknown): WindowTrail | null {
  if (!isObj(raw) || !isFiniteNumber(raw.resetsAt) || !Array.isArray(raw.points)) return null;
  return { resetsAt: raw.resetsAt, points: raw.points.flatMap(parsePoint) };
}

/** What decides whether the file is written again: the trail with its last readings in steps. */
function saveKey(trail: SavedTrail): string {
  const step = (ms: number): number => Math.floor(ms / TRAIL_SAVE_STEP_MS) * TRAIL_SAVE_STEP_MS;
  const coarse: SavedTrail = {};
  for (const [id, t] of Object.entries(trail) as [keyof SavedTrail, WindowTrail][])
    coarse[id] = { ...t, points: t.points.map((p) => ({ ...p, lastAt: step(p.lastAt) })) };
  return serializeUsageTrail(coarse);
}

/** Untrusted file content; null when it is no readable version-1 file. Bad entries are skipped. */
export function parseUsageTrail(text: string): SavedTrail | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(raw) || raw.v !== 1 || !isObj(raw.windows)) return null;
  const out: SavedTrail = {};
  const fiveHour = parseWindow(raw.windows.five_hour);
  if (fiveHour) out.five_hour = fiveHour;
  const sevenDay = parseWindow(raw.windows.seven_day);
  if (sevenDay) out.seven_day = sevenDay;
  return out;
}

/** The trail the limit forecast is computed from survives a restart. Call it before the first usage reading. */
export function keepUsageTrail(o: KeepOptions): Promise<void> {
  return keepFile({
    ...o,
    name: "usage trail",
    restore: (text) => {
      const trail = parseUsageTrail(text);
      if (trail) o.hub.restoreUsageTrail(trail, o.now());
      return trail && o.now();
    },
    current: () => {
      const trail = o.hub.usageTrail();
      return { key: saveKey(trail), text: () => serializeUsageTrail(trail) };
    },
  });
}
