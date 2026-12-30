import type { SavedTrail, TrailPoint, WindowTrail } from "@vibetribe/core";
import { isFiniteNumber, isObj } from "@vibetribe/protocol";
import { type KeepOptions, keepFile } from "../keep-file";

/** File format version 1: times and percentages only. */
export function serializeUsageTrail(trail: SavedTrail): string {
  return JSON.stringify({ v: 1, windows: trail });
}

function parseWindow(raw: unknown): WindowTrail | null {
  if (!isObj(raw) || !isFiniteNumber(raw.resetsAt) || !Array.isArray(raw.points)) return null;
  const points = raw.points.flatMap((p: unknown): TrailPoint[] =>
    isObj(p) && isFiniteNumber(p.at) && isFiniteNumber(p.usedPct)
      ? [{ at: p.at, usedPct: p.usedPct }]
      : [],
  );
  return { resetsAt: raw.resetsAt, points };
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
      const text = serializeUsageTrail(o.hub.usageTrail());
      return { key: text, text: () => text };
    },
  });
}
