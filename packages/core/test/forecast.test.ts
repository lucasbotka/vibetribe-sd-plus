import { describe, expect, it } from "vitest";
import { FORECAST_MIN_AGE_MS, FORECAST_SPAN_MS, forecastOf } from "../src/forecast";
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
const point = (atMin: number, usedPct: number, lastMin = atMin) => ({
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
    expect(f?.points).toEqual([point(60, 10), point(90, 20), point(100, 25), point(120, 40)]);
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

  it("is spread over a pause in readings: a rise found after it did not happen within the span", () => {
    const f = fiveHour([
      [60, 10],
      [240, 50],
    ]).forecast("five_hour", T0 + 240 * M);
    expect(f?.ratePerHour).toBeCloseTo(40 / 3);
    expect(f?.outAt).toBeNull();
    expect(f?.endPct).toBeCloseTo(50 + 40 / 3);

    const s = new LimitsStore();
    s.ingestEndpoint({ sevenDay: { usedPct: 20, resetsAt: WR } }, W0 + D);
    s.ingestEndpoint({ sevenDay: { usedPct: 40, resetsAt: WR } }, W0 + 3.7 * D);
    const week = s.forecast("seven_day", W0 + 3.7 * D);
    expect((week?.ratePerHour ?? 0) * 24).toBeCloseTo(20 / 2.7);
    expect(week?.outAt).toBeNull();
  });

  it("counts a percentage as held from its first to its last reading, rising only after that", () => {
    const s = fiveHour([
      [60, 10],
      [100, 10],
      [120, 30],
    ]);
    const f = s.forecast("five_hour", T0 + 120 * M);
    expect(f?.points).toEqual([point(60, 10, 100), point(120, 30)]);
    expect(f?.ratePerHour).toBeCloseTo(40);
    s.ingestEndpoint({ fiveHour: { usedPct: 30, resetsAt: R } }, T0 + 140 * M);
    expect(s.forecast("five_hour", T0 + 140 * M)?.ratePerHour).toBeCloseTo(20);
  });

  it("is not known in the first 15 minutes of a 5-hour window, but the trail is", () => {
    expect(FORECAST_MIN_AGE_MS).toEqual({ five_hour: 15 * M, seven_day: D });
    const early = fiveHour([[14, 3]]).forecast("five_hour", T0 + 14 * M);
    expect(early).toEqual({
      asOf: T0 + 14 * M,
      ratePerHour: null,
      outAt: null,
      endPct: null,
      points: [point(14, 3)],
    });
    const f = fiveHour([[15, 3]]).forecast("five_hour", T0 + 15 * M);
    expect(f?.ratePerHour).toBeCloseTo(12);
    expect(f?.endPct).toBeCloseTo(60);
  });

  it("is not known in the first day of a week: part of a working day is no daily speed", () => {
    const s = new LimitsStore();
    s.ingestEndpoint({ sevenDay: { usedPct: 5, resetsAt: WR } }, W0 + H);
    s.ingestEndpoint({ sevenDay: { usedPct: 15, resetsAt: WR } }, W0 + 8 * H);
    expect(s.forecast("seven_day", W0 + 8 * H)).toMatchObject({
      asOf: W0 + 8 * H,
      ratePerHour: null,
      outAt: null,
      endPct: null,
      points: { length: 2 },
    });
    s.ingestEndpoint({ sevenDay: { usedPct: 15, resetsAt: WR } }, W0 + D - 1);
    expect(s.forecast("seven_day", W0 + D - 1)?.ratePerHour).toBeNull();
    s.ingestEndpoint({ sevenDay: { usedPct: 100, resetsAt: WR } }, W0 + D - 1);
    expect(s.forecast("seven_day", W0 + D - 1)).toMatchObject({
      ratePerHour: null,
      outAt: W0 + D - 1,
      endPct: 100,
    });
  });

  it("of a week is the average since it began when the trail began later than a day ago", () => {
    const s = new LimitsStore();
    s.ingestEndpoint({ sevenDay: { usedPct: 30, resetsAt: WR } }, W0 + 3 * D);
    const f = s.forecast("seven_day", W0 + 3 * D);
    expect((f?.ratePerHour ?? 0) * 24).toBeCloseTo(10);
    expect(f?.endPct).toBeCloseTo(70);
    const first = new LimitsStore();
    first.ingestEndpoint({ sevenDay: { usedPct: 12, resetsAt: WR } }, W0 + D);
    expect((first.forecast("seven_day", W0 + D)?.ratePerHour ?? 0) * 24).toBeCloseTo(12);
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

  it("takes the rise from whole percents and what is left from the real percentage", () => {
    const s = fiveHour([
      [60, 10.2],
      [70, 10.4],
      [90, 20.6],
    ]);
    const f = s.forecast("five_hour", T0 + 90 * M);
    expect(f?.points).toEqual([point(60, 10, 70), point(90, 21)]);
    expect(f?.ratePerHour).toBeCloseTo((21 - 10) * 2);
    expect(f?.endPct).toBeCloseTo(20.6 + 11 * 2 * 3.5);
    const out = fiveHour([
      [60, 10.2],
      [90, 40.4],
    ]).forecast("five_hour", T0 + 90 * M);
    expect(out?.ratePerHour).toBeCloseTo(60);
    expect(out?.outAt).toBe(Math.round(T0 + 90 * M + (59.6 / 60) * H));
  });

  it("is none for a fraction of a percent that was held", () => {
    const f = fiveHour([
      [60, 10.4],
      [120, 10.4],
    ]).forecast("five_hour", T0 + 120 * M);
    expect(f?.points).toEqual([point(60, 10, 120)]);
    expect(f?.ratePerHour).toBe(0);
    expect(f?.outAt).toBeNull();
    expect(f?.endPct).toBe(10.4);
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

  it("has passed its reset time: the projected use is the use, never less", () => {
    const late = { usedPct: 40, resetsAt: R, receivedAt: R + 10 * M };
    expect(forecastOf("five_hour", late, [])).toMatchObject({ outAt: null, endPct: 40 });
    expect(forecastOf("five_hour", late, [point(60, 10), point(310, 40)]).endPct).toBe(40);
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
    expect(moving?.points).toEqual([point(60, 10), point(80, 20, 100)]);
    expect(moving?.ratePerHour).toBeCloseTo(10);
    expect(moving?.endPct).toBeCloseTo(20 + (10 * 200) / 60);
    s.ingestEndpoint({ fiveHour: { usedPct: 20, resetsAt: R } }, T0 + 115 * M);
    const still = s.forecast("five_hour", T0 + 115 * M);
    expect(still).toMatchObject({ asOf: T0 + 115 * M, ratePerHour: 0, outAt: null, endPct: 20 });
    expect(still?.points).toEqual([point(60, 10), point(80, 20, 115)]);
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
    expect(s.forecast("five_hour", T0 + 80 * M)?.points).toEqual([point(80, 14)]);
  });

  it("after a statusline stopped reporting the ended window", () => {
    const s = new LimitsStore();
    s.ingestStatusline({ fiveHour: { usedPct: 80, resetsAt: R } }, T0 + 60 * M, "s");
    s.ingestStatusline({}, R + M, "s");
    expect(s.forecast("five_hour", R + M)).toBeNull();
    expect(s.trail()).toEqual({});
  });
});
