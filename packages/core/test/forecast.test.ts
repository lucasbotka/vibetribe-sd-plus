import { describe, expect, it } from "vitest";
import {
  FORECAST_MIN_AGE_MS,
  FORECAST_SPAN_MS,
  MAX_TRAIL_POINTS,
  UsageTrail,
} from "../src/forecast";
import { LimitsStore } from "../src/limits";

const M = 60_000;
const H = 60 * M;
const D = 24 * H;
/** the 5-hour window under test starts at T0 and resets at R */
const T0 = 1_000 * H;
const R = T0 + 5 * H;
/** the weekly window under test */
const W0 = 2_000 * H;
const WR = W0 + 7 * D;

function fiveHour(readings: [atMin: number, usedPct: number][], resetsAt = R): LimitsStore {
  const s = new LimitsStore();
  for (const [atMin, usedPct] of readings)
    s.ingestEndpoint({ fiveHour: { usedPct, resetsAt } }, T0 + atMin * M);
  return s;
}

describe("the forecast's speed", () => {
  it("is the rise over the last 30 minutes before the last reading", () => {
    const s = fiveHour([
      [60, 10],
      [90, 20],
      [100, 25],
      [120, 40],
    ]);
    const f = s.forecast("five_hour", T0 + 121 * M);
    expect(f?.asOf).toBe(T0 + 120 * M);
    expect(f?.ratePerHour).toBeCloseTo(40);
    expect(f?.outAt).toBe(T0 + 210 * M);
    expect(f?.endPct).toBe(100);
    expect(f?.points).toEqual([
      { at: T0 + 60 * M, usedPct: 10 },
      { at: T0 + 90 * M, usedPct: 20 },
      { at: T0 + 100 * M, usedPct: 25 },
      { at: T0 + 120 * M, usedPct: 40 },
    ]);
  });

  it("is the rise over the last 24 hours for the week", () => {
    expect(FORECAST_SPAN_MS).toEqual({ five_hour: 30 * M, seven_day: D });
    const s = new LimitsStore();
    s.ingestEndpoint({ sevenDay: { usedPct: 10, resetsAt: WR } }, W0 + D);
    s.ingestEndpoint({ sevenDay: { usedPct: 30, resetsAt: WR } }, W0 + 2 * D);
    const f = s.forecast("seven_day", W0 + 2 * D);
    expect(f?.ratePerHour).toBeCloseTo(20 / 24);
    expect(f?.outAt).toBe(W0 + 2 * D + 3.5 * D);
    expect(f?.endPct).toBe(100);
  });

  it("is the average since the window began while the trail is younger than the span", () => {
    const f = fiveHour([[60, 10]]).forecast("five_hour", T0 + 60 * M);
    expect(f?.ratePerHour).toBeCloseTo(10);
    expect(f?.outAt).toBeNull();
    expect(f?.endPct).toBeCloseTo(50);
  });

  it("is not known in the first 15 minutes of a window, but the trail is", () => {
    expect(FORECAST_MIN_AGE_MS).toBe(15 * M);
    const early = fiveHour([[14, 3]]).forecast("five_hour", T0 + 14 * M);
    expect(early).toEqual({
      asOf: T0 + 14 * M,
      ratePerHour: null,
      outAt: null,
      endPct: null,
      points: [{ at: T0 + 14 * M, usedPct: 3 }],
    });
    const f = fiveHour([[15, 3]]).forecast("five_hour", T0 + 15 * M);
    expect(f?.ratePerHour).toBeCloseTo(12);
    expect(f?.endPct).toBeCloseTo(60);
  });

  it("is never negative: a falling percentage is a point and a standstill", () => {
    const f = fiveHour([
      [60, 30],
      [80, 40],
      [120, 25],
    ]).forecast("five_hour", T0 + 120 * M);
    expect(f?.points.map((p) => p.usedPct)).toEqual([30, 40, 25]);
    expect(f?.ratePerHour).toBe(0);
    expect(f?.outAt).toBeNull();
    expect(f?.endPct).toBe(25);
  });
});

describe("whether the limit lasts", () => {
  it("runs out before the reset, or lasts with the projected use at the reset", () => {
    const out = fiveHour([[60, 25]]).forecast("five_hour", T0 + 60 * M);
    expect(out?.outAt).toBe(T0 + 4 * H);
    expect(out?.endPct).toBe(100);
    const lasts = fiveHour([[120, 30]]).forecast("five_hour", T0 + 120 * M);
    expect(lasts?.outAt).toBeNull();
    expect(lasts?.endPct).toBeCloseTo(75);
  });

  it("lasts when it would run out exactly at the reset", () => {
    const f = fiveHour([[60, 20]]).forecast("five_hour", T0 + 60 * M);
    expect(f?.outAt).toBeNull();
    expect(f?.endPct).toBeCloseTo(100);
  });

  it("is used up at 100 %, as of the reading that said so", () => {
    const f = fiveHour([
      [60, 50],
      [120, 100],
    ]).forecast("five_hour", T0 + 130 * M);
    expect(f?.outAt).toBe(T0 + 120 * M);
    expect(f?.endPct).toBe(100);
    const early = fiveHour([[5, 100]]).forecast("five_hour", T0 + 5 * M);
    expect(early).toMatchObject({ ratePerHour: null, outAt: T0 + 5 * M, endPct: 100 });
  });

  it("changes only with a reading, not with the time", () => {
    const s = fiveHour([[60, 10]]);
    expect(s.forecast("five_hour", R - 1)).toEqual(s.forecast("five_hour", T0 + 60 * M));
  });

  it("an unchanged repeat adds no point, but the forecast moves to its time", () => {
    const s = fiveHour([
      [60, 10],
      [80, 20],
      [100, 20],
    ]);
    const moving = s.forecast("five_hour", T0 + 100 * M);
    expect(moving?.asOf).toBe(T0 + 100 * M);
    expect(moving?.points).toHaveLength(2);
    expect(moving?.ratePerHour).toBeCloseTo(20);
    expect(moving?.endPct).toBeCloseTo(20 + (20 * 200) / 60);
    s.ingestEndpoint({ fiveHour: { usedPct: 20, resetsAt: R } }, T0 + 115 * M);
    const still = s.forecast("five_hour", T0 + 115 * M);
    expect(still).toMatchObject({ asOf: T0 + 115 * M, ratePerHour: 0, outAt: null, endPct: 20 });
    expect(still?.points).toHaveLength(2);
  });
});

describe("no forecast", () => {
  it("without a reading", () => {
    expect(new LimitsStore().forecast("five_hour", T0)).toBeNull();
  });

  it("once the window has ended", () => {
    const s = fiveHour([[60, 10]]);
    expect(s.forecast("five_hour", R - 1)).not.toBeNull();
    expect(s.forecast("five_hour", R)).toBeNull();
  });

  it("for a window without a reset time, which also ends its trail", () => {
    const s = fiveHour([[60, 10]]);
    s.ingestEndpoint({ fiveHour: { usedPct: 12, resetsAt: null } }, T0 + 70 * M);
    expect(s.forecast("five_hour", T0 + 70 * M)).toBeNull();
    expect(s.trail()).toEqual({});
    s.ingestEndpoint({ fiveHour: { usedPct: 14, resetsAt: R } }, T0 + 80 * M);
    expect(s.forecast("five_hour", T0 + 80 * M)?.points).toEqual([
      { at: T0 + 80 * M, usedPct: 14 },
    ]);
  });

  it("after a statusline stopped reporting the ended window", () => {
    const s = new LimitsStore();
    s.ingestStatusline({ fiveHour: { usedPct: 80, resetsAt: R } }, T0 + 60 * M, "s");
    s.ingestStatusline({}, R + M, "s");
    expect(s.forecast("five_hour", R + M)).toBeNull();
    expect(s.trail()).toEqual({});
  });
});

describe("the trail", () => {
  it("is fed by both sources", () => {
    const s = fiveHour([[60, 10]]);
    s.ingestStatusline({ fiveHour: { usedPct: 12, resetsAt: R } }, T0 + 62 * M, "s");
    expect(s.trail()).toEqual({
      five_hour: {
        resetsAt: R,
        points: [
          { at: T0 + 60 * M, usedPct: 10 },
          { at: T0 + 62 * M, usedPct: 12 },
        ],
      },
    });
  });

  it("starts anew with another reset time", () => {
    const s = fiveHour([
      [60, 10],
      [120, 40],
    ]);
    s.ingestEndpoint({ fiveHour: { usedPct: 2, resetsAt: R + 5 * H } }, R + 20 * M);
    const f = s.forecast("five_hour", R + 20 * M);
    expect(f?.points).toEqual([{ at: R + 20 * M, usedPct: 2 }]);
    expect(f?.ratePerHour).toBeCloseTo(6);
  });

  it("goes on when the reset time differs by up to a minute between the sources", () => {
    const s = new LimitsStore();
    s.ingestStatusline({ fiveHour: { usedPct: 10, resetsAt: R } }, T0 + 60 * M, "s");
    s.ingestEndpoint({ fiveHour: { usedPct: 20, resetsAt: R + 400 } }, T0 + 90 * M);
    s.ingestEndpoint({ fiveHour: { usedPct: 30, resetsAt: R - 60_000 } }, T0 + 100 * M);
    expect(s.trail().five_hour).toMatchObject({ resetsAt: R, points: { length: 3 } });
    s.ingestEndpoint({ fiveHour: { usedPct: 31, resetsAt: R + 60_001 } }, T0 + 110 * M);
    expect(s.trail().five_hour?.points).toEqual([{ at: T0 + 110 * M, usedPct: 31 }]);
  });

  it("ignores a reading older than its last point", () => {
    const trail = new UsageTrail();
    trail.note("five_hour", { usedPct: 30, resetsAt: R }, T0 + 120 * M);
    trail.note("five_hour", { usedPct: 20, resetsAt: R }, T0 + 60 * M);
    expect(trail.points("five_hour")).toEqual([{ at: T0 + 120 * M, usedPct: 30 }]);
    const s = fiveHour([
      [120, 30],
      [60, 20],
    ]);
    expect(s.forecast("five_hour", T0 + 120 * M)?.points).toHaveLength(1);
  });

  it("keeps the windows apart", () => {
    const s = fiveHour([[60, 10]]);
    s.ingestEndpoint({ sevenDay: { usedPct: 5, resetsAt: WR } }, T0 + 60 * M);
    expect(s.trail().five_hour?.points).toHaveLength(1);
    expect(s.trail().seven_day).toEqual({
      resetsAt: WR,
      points: [{ at: T0 + 60 * M, usedPct: 5 }],
    });
  });

  it("holds percentages within 0 to 100, like the window", () => {
    const s = fiveHour([[60, 130]]);
    expect(s.trail().five_hour?.points).toEqual([{ at: T0 + 60 * M, usedPct: 100 }]);
  });

  it("drops its oldest points beyond MAX_TRAIL_POINTS", () => {
    const trail = new UsageTrail();
    for (let i = 0; i < MAX_TRAIL_POINTS + 3; i++)
      trail.note("seven_day", { usedPct: i % 2, resetsAt: WR }, W0 + i * M);
    const points = trail.points("seven_day");
    expect(points).toHaveLength(MAX_TRAIL_POINTS);
    expect(points[0]?.at).toBe(W0 + 3 * M);
  });

  it("hands out copies", () => {
    const s = fiveHour([[60, 10]]);
    const saved = s.trail();
    saved.five_hour?.points.push({ at: T0 + 61 * M, usedPct: 99 });
    s.forecast("five_hour", T0 + 60 * M)?.points.pop();
    expect(s.trail().five_hour?.points).toEqual([{ at: T0 + 60 * M, usedPct: 10 }]);
  });
});

describe("a restored trail", () => {
  const saved = {
    five_hour: {
      resetsAt: R,
      points: [
        { at: T0 + 60 * M, usedPct: 10 },
        { at: T0 + 90 * M, usedPct: 20 },
      ],
    },
  };

  it("keeps a current window and drops an ended one", () => {
    const s = new LimitsStore();
    s.restoreTrail(
      { ...saved, seven_day: { resetsAt: T0 + 100 * M, points: [{ at: T0, usedPct: 50 }] } },
      T0 + 100 * M,
    );
    expect(s.trail()).toEqual(saved);
    expect(s.forecast("five_hour", T0 + 100 * M)).toBeNull();
  });

  it("is continued by a reading for the same reset time", () => {
    const s = new LimitsStore();
    s.restoreTrail(saved, T0 + 100 * M);
    s.ingestEndpoint({ fiveHour: { usedPct: 40, resetsAt: R + 500 } }, T0 + 120 * M);
    const f = s.forecast("five_hour", T0 + 120 * M);
    expect(f?.points).toHaveLength(3);
    expect(f?.ratePerHour).toBeCloseTo(40);
  });

  it("is replaced by a reading for another reset time", () => {
    const s = new LimitsStore();
    s.restoreTrail(saved, T0 + 100 * M);
    s.ingestEndpoint({ fiveHour: { usedPct: 1, resetsAt: R + 5 * H } }, R + M);
    expect(s.trail().five_hour).toEqual({
      resetsAt: R + 5 * H,
      points: [{ at: R + M, usedPct: 1 }],
    });
  });

  it("takes only points that are finite, in ascending time and within 0 to 100", () => {
    const s = new LimitsStore();
    s.restoreTrail(
      {
        five_hour: {
          resetsAt: R,
          points: [
            { at: T0 + 60 * M, usedPct: 10 },
            { at: Number.NaN, usedPct: 11 },
            { at: T0 + 50 * M, usedPct: 12 },
            { at: T0 + 70 * M, usedPct: 101 },
            { at: T0 + 71 * M, usedPct: -1 },
            { at: T0 + 72 * M, usedPct: Number.POSITIVE_INFINITY },
            { at: T0 + 80 * M, usedPct: 15 },
          ],
        },
        seven_day: { resetsAt: Number.NaN, points: [{ at: T0, usedPct: 1 }] },
      },
      T0 + 100 * M,
    );
    expect(s.trail()).toEqual({
      five_hour: {
        resetsAt: R,
        points: [
          { at: T0 + 60 * M, usedPct: 10 },
          { at: T0 + 80 * M, usedPct: 15 },
        ],
      },
    });
  });

  it("does not show points newer than the reading the forecast is computed from", () => {
    const s = new LimitsStore();
    s.restoreTrail(saved, T0 + 100 * M);
    s.ingestEndpoint({ fiveHour: { usedPct: 12, resetsAt: R } }, T0 + 70 * M);
    const f = s.forecast("five_hour", T0 + 100 * M);
    expect(f?.asOf).toBe(T0 + 70 * M);
    expect(f?.points).toEqual([{ at: T0 + 60 * M, usedPct: 10 }]);
    expect(f?.ratePerHour).toBeCloseTo((12 / 70) * 60);
  });
});
