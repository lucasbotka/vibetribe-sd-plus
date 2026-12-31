import { describe, expect, it } from "vitest";
import { MAX_TRAIL_POINTS, type TrailPoint, UsageTrail } from "../src/forecast";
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

/** a trail point of the 5-hour window, first read at `atMin` and last at `lastMin` */
const point = (atMin: number, usedPct: number, lastMin = atMin): TrailPoint => ({
  at: T0 + atMin * M,
  lastAt: T0 + lastMin * M,
  usedPct,
});

function fiveHour(readings: [atMin: number, usedPct: number][], resetsAt = R): LimitsStore {
  const s = new LimitsStore();
  for (const [atMin, usedPct] of readings)
    s.ingestEndpoint({ fiveHour: { usedPct, resetsAt } }, T0 + atMin * M);
  return s;
}

describe("the trail", () => {
  it("is fed by both sources", () => {
    const s = fiveHour([[60, 10]]);
    s.ingestStatusline({ fiveHour: { usedPct: 12, resetsAt: R } }, T0 + 62 * M, "s");
    expect(s.trail()).toEqual({
      five_hour: { resetsAt: R, points: [point(60, 10), point(62, 12)] },
    });
  });

  it("an unchanged repeat moves the time its percentage was last read", () => {
    const s = fiveHour([
      [60, 10],
      [65, 10],
    ]);
    s.ingestStatusline({ fiveHour: { usedPct: 10, resetsAt: R } }, T0 + 70 * M, "s");
    s.ingestStatusline({ fiveHour: { usedPct: 10, resetsAt: R } }, T0 + 71 * M, "s");
    expect(s.trail().five_hour?.points).toEqual([point(60, 10, 71)]);
    s.ingestEndpoint({ fiveHour: { usedPct: 11, resetsAt: R } }, T0 + 75 * M);
    expect(s.trail().five_hour?.points).toEqual([point(60, 10, 71), point(75, 11)]);
  });

  it("gets a new point only when the whole percent changes", () => {
    const trail = new UsageTrail();
    for (const [atMin, usedPct] of [
      [60, 10.5],
      [61, 10.6],
      [62, 11.4],
      [63, 11.5],
      [64, 11.2],
    ] as const)
      trail.note("five_hour", { usedPct, resetsAt: R }, T0 + atMin * M);
    expect(trail.points("five_hour", R)).toEqual([point(60, 11, 62), point(63, 12), point(64, 11)]);
  });

  it("starts anew with a later reset time", () => {
    const s = fiveHour([
      [60, 10],
      [120, 40],
    ]);
    s.ingestEndpoint({ fiveHour: { usedPct: 2, resetsAt: R + 5 * H } }, R + 20 * M);
    const f = s.forecast("five_hour", R + 20 * M);
    expect(f?.points).toEqual([point(320, 2)]);
    expect(f?.ratePerHour).toBeCloseTo(6);
  });

  it("ignores a reading for an earlier reset time and keeps it out of that reading's forecast", () => {
    const s = fiveHour(
      [
        [310, 5],
        [330, 12],
      ],
      R + 5 * H,
    );
    const kept = s.trail();
    s.ingestEndpoint({ fiveHour: { usedPct: 80, resetsAt: R } }, T0 + 331 * M);
    expect(s.trail()).toEqual(kept);
    const trail = new UsageTrail();
    trail.note("five_hour", { usedPct: 12, resetsAt: R + 5 * H }, T0 + 330 * M);
    trail.note("five_hour", { usedPct: 80, resetsAt: R }, T0 + 331 * M);
    expect(trail.points("five_hour", R + 5 * H)).toEqual([point(330, 12)]);
    expect(trail.points("five_hour", R)).toEqual([]);
    expect(trail.points("seven_day", R + 5 * H)).toEqual([]);
  });

  it("goes on when the reset time differs by up to a minute between the sources", () => {
    const s = new LimitsStore();
    s.ingestStatusline({ fiveHour: { usedPct: 10, resetsAt: R } }, T0 + 60 * M, "s");
    s.ingestEndpoint({ fiveHour: { usedPct: 20, resetsAt: R + 400 } }, T0 + 90 * M);
    s.ingestEndpoint({ fiveHour: { usedPct: 30, resetsAt: R - 60_000 } }, T0 + 100 * M);
    expect(s.trail().five_hour).toMatchObject({ resetsAt: R, points: { length: 3 } });
    expect(s.forecast("five_hour", T0 + 100 * M)?.points).toHaveLength(3);
    s.ingestEndpoint({ fiveHour: { usedPct: 31, resetsAt: R + 60_001 } }, T0 + 110 * M);
    expect(s.trail().five_hour?.points).toEqual([point(110, 31)]);
  });

  it("ignores a reading older than the last one it holds", () => {
    const trail = new UsageTrail();
    trail.note("five_hour", { usedPct: 30, resetsAt: R }, T0 + 120 * M);
    trail.note("five_hour", { usedPct: 30, resetsAt: R }, T0 + 130 * M);
    trail.note("five_hour", { usedPct: 20, resetsAt: R }, T0 + 60 * M);
    trail.note("five_hour", { usedPct: 25, resetsAt: R }, T0 + 125 * M);
    trail.note("five_hour", { usedPct: 30, resetsAt: R }, T0 + 125 * M);
    expect(trail.points("five_hour", R)).toEqual([point(120, 30, 130)]);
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
    expect(s.trail().seven_day).toEqual({ resetsAt: WR, points: [point(60, 5)] });
  });

  it("holds percentages within 0 to 100, like the window", () => {
    const s = fiveHour([[60, 130]]);
    expect(s.trail().five_hour?.points).toEqual([point(60, 100)]);
  });

  it("drops its oldest points beyond MAX_TRAIL_POINTS", () => {
    const trail = new UsageTrail();
    for (let i = 0; i < MAX_TRAIL_POINTS + 3; i++)
      trail.note("seven_day", { usedPct: i % 2, resetsAt: WR }, W0 + i * M);
    const points = trail.points("seven_day", WR);
    expect(points).toHaveLength(MAX_TRAIL_POINTS);
    expect(points[0]?.at).toBe(W0 + 3 * M);
  });

  it("hands out copies", () => {
    const s = fiveHour([[60, 10]]);
    const saved = s.trail();
    saved.five_hour?.points.push(point(61, 99));
    const first = saved.five_hour?.points[0];
    if (first) first.lastAt = T0;
    s.forecast("five_hour", T0 + 60 * M)?.points.pop();
    expect(s.trail().five_hour?.points).toEqual([point(60, 10)]);
  });
});

describe("a restored trail", () => {
  const saved = { five_hour: { resetsAt: R, points: [point(60, 10, 75), point(90, 20)] } };

  it("keeps a current window and drops an ended one", () => {
    const s = new LimitsStore();
    s.restoreTrail(
      { ...saved, seven_day: { resetsAt: T0 + 100 * M, points: [point(0, 50)] } },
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

  it("is replaced by a reading for a later reset time, not by one for an earlier", () => {
    const s = new LimitsStore();
    s.restoreTrail(saved, T0 + 100 * M);
    s.ingestEndpoint({ fiveHour: { usedPct: 90, resetsAt: R - 5 * H } }, T0 + 101 * M);
    expect(s.trail()).toEqual(saved);
    s.ingestEndpoint({ fiveHour: { usedPct: 1, resetsAt: R + 5 * H } }, R + M);
    expect(s.trail().five_hour).toEqual({ resetsAt: R + 5 * H, points: [point(301, 1)] });
  });

  it("takes only points that are finite, in ascending time and within 0 to 100", () => {
    const s = new LimitsStore();
    s.restoreTrail(
      {
        five_hour: {
          resetsAt: R,
          points: [
            point(60, 10, 65),
            { ...point(66, 11), at: Number.NaN },
            { ...point(66, 11), lastAt: Number.POSITIVE_INFINITY },
            { at: T0 + 66 * M, usedPct: 11 } as TrailPoint,
            point(50, 12),
            point(64, 12, 70),
            point(68, 12, 67),
            point(70, 101),
            point(71, -1),
            point(72, Number.POSITIVE_INFINITY),
            point(65, 15, 80),
          ],
        },
        seven_day: { resetsAt: Number.NaN, points: [point(0, 1)] },
      },
      T0 + 100 * M,
    );
    expect(s.trail()).toEqual({
      five_hour: { resetsAt: R, points: [point(60, 10, 65), point(65, 15, 80)] },
    });
  });

  it("is unchanged when its times fit the current time, up to a window ahead", () => {
    const now = T0 + 100 * M;
    const healthy = {
      five_hour: { resetsAt: R, points: [point(60, 10, 75), point(90, 20, 100)] },
      seven_day: { resetsAt: now + 7 * D + 60_000, points: [point(100, 0)] },
    };
    const s = new LimitsStore();
    s.restoreTrail(healthy, now);
    expect(s.trail()).toEqual(healthy);
    s.restoreTrail({ five_hour: { resetsAt: now + 5 * H + 60_000, points: [point(100, 0)] } }, now);
    expect(s.trail().five_hour?.points).toEqual([point(100, 0)]);
  });

  it("drops points first read after the current time", () => {
    const s = new LimitsStore();
    s.restoreTrail(
      { five_hour: { resetsAt: R, points: [point(60, 10, 75), point(90, 20), point(101, 30)] } },
      T0 + 100 * M,
    );
    expect(s.trail()).toEqual(saved);
    s.restoreTrail({ five_hour: { resetsAt: R, points: [point(101, 30, 110)] } }, T0 + 100 * M);
    expect(s.trail()).toEqual({ five_hour: { resetsAt: R, points: [] } });
  });

  it("clips a last reading after the current time, so the next real reading counts", () => {
    const s = new LimitsStore();
    s.restoreTrail(
      { five_hour: { resetsAt: R, points: [point(60, 10, 75), point(90, 20, 290)] } },
      T0 + 100 * M,
    );
    expect(s.trail().five_hour?.points).toEqual([point(60, 10, 75), point(90, 20, 100)]);
    s.ingestEndpoint({ fiveHour: { usedPct: 22, resetsAt: R } }, T0 + 120 * M);
    expect(s.trail().five_hour?.points.at(-1)).toEqual(point(120, 22));
    expect(s.forecast("five_hour", T0 + 120 * M)?.ratePerHour).toBeCloseTo(4);
  });

  it("drops a trail whose reset time is further ahead than its window is long", () => {
    const now = T0 + 100 * M;
    const s = new LimitsStore();
    s.restoreTrail(
      {
        five_hour: { resetsAt: now + 5 * H + 60_001, points: [point(60, 10)] },
        seven_day: { resetsAt: now + 7 * D + 60_001, points: [point(60, 10)] },
      },
      now,
    );
    expect(s.trail()).toEqual({});
    s.ingestEndpoint({ fiveHour: { usedPct: 12, resetsAt: R } }, now + M);
    expect(s.trail()).toEqual({ five_hour: { resetsAt: R, points: [point(101, 12)] } });
  });

  it("holds whole percents, so a repeat of one continues its point", () => {
    const s = new LimitsStore();
    s.restoreTrail(
      { five_hour: { resetsAt: R, points: [point(60, 9.6, 75), point(90, 20.4)] } },
      T0 + 100 * M,
    );
    expect(s.trail()).toEqual(saved);
    s.ingestEndpoint({ fiveHour: { usedPct: 20, resetsAt: R } }, T0 + 110 * M);
    expect(s.trail().five_hour?.points).toEqual([point(60, 10, 75), point(90, 20, 110)]);
  });

  it("keeps the newest MAX_TRAIL_POINTS points of a longer one", () => {
    const points = Array.from({ length: MAX_TRAIL_POINTS + 2 }, (_, i) => point(i, i % 2));
    const s = new LimitsStore();
    s.restoreTrail({ seven_day: { resetsAt: T0 + 7 * D, points } }, T0 + 600 * M);
    expect(s.trail().seven_day?.points).toEqual(points.slice(2));
  });

  it("does not show points newer than the reading the forecast is computed from", () => {
    const s = new LimitsStore();
    s.restoreTrail(saved, T0 + 100 * M);
    s.ingestEndpoint({ fiveHour: { usedPct: 12, resetsAt: R } }, T0 + 70 * M);
    const f = s.forecast("five_hour", T0 + 100 * M);
    expect(f?.asOf).toBe(T0 + 70 * M);
    expect(f?.points).toEqual([point(60, 10, 70)]);
    expect(f?.ratePerHour).toBeCloseTo((12 / 70) * 60);
  });
});
