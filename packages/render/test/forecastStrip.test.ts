import type { ForecastView, TrailPoint, WindowView } from "@vibetribe/core";
import { describe, expect, it } from "vitest";
import { forecastStrip } from "../src/sessions/forecast";
import { limitTile } from "../src/sessions/fromCore";

const TZ = "Europe/Berlin";
const H = 3_600_000;
const DAY = 24 * H;
/** Saturday 14:00 in Berlin */
const NOW = Date.UTC(2026, 9, 10, 12, 0);

const fiveHour = (over: Partial<WindowView> = {}): WindowView => ({
  id: "five_hour",
  usedPct: 58,
  resetsAt: NOW + 2.5 * H,
  pacePct: 50,
  aheadOfPlan: false,
  level: "neutral",
  stale: false,
  receivedAt: NOW,
  rolledOver: false,
  ...over,
});

const week = (over: Partial<WindowView> = {}): WindowView => ({
  ...fiveHour(),
  id: "seven_day",
  usedPct: 66,
  resetsAt: NOW + 3.5 * DAY,
  ...over,
});

/** a trail point first read `agoH` hours before NOW and last read `lastAgoH` hours before it */
const point = (agoH: number, usedPct: number, lastAgoH = agoH): TrailPoint => ({
  at: NOW - agoH * H,
  lastAt: NOW - lastAgoH * H,
  usedPct,
});

const view = (over: Partial<ForecastView> = {}): ForecastView => ({
  asOf: NOW,
  ratePerHour: 24,
  outAt: NOW + 1.75 * H,
  endPct: 100,
  points: [point(2, 10, 1.5), point(1, 34), point(0.25, 58, 0)],
  ...over,
});

const lasting = (over: Partial<ForecastView> = {}): ForecastView =>
  view({ ratePerHour: 6, outAt: null, endPct: 73, ...over });

interface Auth {
  auth?: "ok" | "expired";
  noWindow?: boolean;
  loginLeftMs?: number;
}

const strip = (
  label: "5h" | "Week",
  w: WindowView | null,
  f: ForecastView | null,
  o: Auth = {},
  timeZone = TZ,
) =>
  forecastStrip(
    limitTile(label, w, o.auth ?? "ok", NOW, timeZone, o.noWindow ?? false, o.loginLeftMs ?? null),
    w,
    f,
    timeZone,
  );

describe("forecastStrip", () => {
  it("a limit that runs out: the clock time, the speed, the curve and where it ends", () => {
    expect(strip("5h", fiveHour(), view())).toEqual({
      kind: "forecast",
      label: "5h",
      note: null,
      stale: false,
      level: "neutral",
      statement: "Out 15:45",
      speed: "24 %/h",
      curve: [
        { t: 0, pct: 0 },
        { t: 0.1, pct: 10 },
        { t: 0.2, pct: 10 },
        { t: 0.3, pct: 34 },
        { t: 0.45, pct: 58 },
        { t: 0.5, pct: 58 },
      ],
      end: { t: 0.85, pct: 100 },
      outFrom: 0.85,
    });
  });

  it("the curve is flat while a percentage was read again and rises between readings", () => {
    const m = strip(
      "5h",
      fiveHour({ usedPct: 50 }),
      lasting({ points: [point(2, 10, 1), point(0.5, 50, 0)] }),
    );
    expect(m.curve).toEqual([
      { t: 0, pct: 0 },
      { t: 0.1, pct: 10 },
      { t: 0.3, pct: 10 },
      { t: 0.4, pct: 50 },
      { t: 0.5, pct: 50 },
    ]);
  });

  it("places along the window come in steps of half a percent of its length", () => {
    const at = (ms: number) =>
      strip(
        "5h",
        fiveHour({ receivedAt: ms }),
        view({ asOf: ms, outAt: ms + 1.75 * H, points: [point(2, 10, 1.5), point(1, 34)] }),
      );
    const m = at(NOW + 44_000);
    expect(m).toEqual(at(NOW + 1_000));
    expect(m.curve.at(-1)).toEqual({ t: 0.5, pct: 58 });
    expect(m).toMatchObject({ end: { t: 0.85, pct: 100 }, outFrom: 0.85 });
    const next = at(NOW + 46_000);
    expect(next.curve.at(-1)).toEqual({ t: 0.505, pct: 58 });
    expect(next).toMatchObject({ end: { t: 0.855, pct: 100 }, outFrom: 0.855 });
    const days = strip("Week", week(), lasting({ points: [point(50, 20, 49.4)] }));
    expect(days.curve.slice(1, 3)).toEqual([
      { t: 0.2, pct: 20 },
      { t: 0.205, pct: 20 },
    ]);
  });

  it("the projected use at the reset is a whole percent", () => {
    expect(strip("5h", fiveHour(), lasting({ endPct: 72.5 })).end).toEqual({ t: 1, pct: 73 });
    expect(strip("5h", fiveHour(), lasting({ endPct: 73.49 })).end).toEqual({ t: 1, pct: 73 });
    expect(strip("5h", fiveHour(), lasting({ endPct: 73.5 })).end).toEqual({ t: 1, pct: 74 });
  });

  it("a limit that lasts ends at the reset with the projected use", () => {
    const m = strip("5h", fiveHour(), lasting());
    expect(m.statement).toBe("Lasts");
    expect(m.end).toEqual({ t: 1, pct: 73 });
    expect(m.outFrom).toBeNull();
    expect(m.speed).toBe("6 %/h");
  });

  it("a limit at 100 % is used up from the last reading on, with no line ahead", () => {
    const m = strip(
      "5h",
      fiveHour({ usedPct: 100, level: "red" }),
      view({ outAt: NOW, points: [point(1, 100, 0)] }),
    );
    expect(m.statement).toBe("Used up");
    expect(m.end).toBeNull();
    expect(m.outFrom).toBe(0.5);
    expect(m.level).toBe("red");
    expect(m.curve.at(-1)).toEqual({ t: 0.5, pct: 100 });
  });

  it("without a speed yet there is the curve only", () => {
    const m = strip(
      "5h",
      fiveHour({ usedPct: 4, resetsAt: NOW + 4.9 * H }),
      view({ ratePerHour: null, outAt: null, endPct: null, points: [point(0, 4)] }),
    );
    expect(m).toMatchObject({ statement: null, speed: null, end: null, outFrom: null, note: null });
    expect(m.curve).toEqual([
      { t: 0, pct: 0 },
      { t: 0.02, pct: 4 },
    ]);
  });

  it("the week states weekday and clock without a word and counts per day", () => {
    const m = strip("Week", week(), view({ ratePerHour: 0.8, outAt: NOW + 42.5 * H }));
    expect(m.label).toBe("Week");
    expect(m.statement).toBe("Mon 08:30");
    expect(m.speed).toBe("19 %/day");
    expect(m.outFrom).toBe(0.755);
    expect(strip("Week", week(), lasting()).statement).toBe("Lasts");
    const full = strip("Week", week({ usedPct: 100 }), view({ outAt: NOW }));
    expect(full.statement).toBe("Used up");
  });

  it("weekday and clock follow the time zone across midnight", () => {
    const outAt = Date.UTC(2026, 9, 14, 22, 30);
    const w = week({ resetsAt: NOW + 5 * DAY });
    expect(strip("Week", w, view({ outAt })).statement).toBe("Thu 00:30");
    expect(strip("Week", w, view({ outAt }), {}, "America/New_York").statement).toBe("Wed 18:30");
    const asOf = Date.UTC(2026, 9, 10, 21, 0);
    const evening = fiveHour({ receivedAt: asOf, resetsAt: asOf + 3 * H });
    expect(strip("5h", evening, view({ asOf, outAt: asOf + 1.5 * H })).statement).toBe("Out 00:30");
  });

  it.each([
    ["5h", 23.5, "24 %/h"],
    ["5h", 0.5, "1 %/h"],
    ["5h", 0.49, "<1 %/h"],
    ["5h", 0, "0 %/h"],
    ["5h", 400, "400 %/h"],
    ["Week", 100 / 24, "100 %/day"],
    ["Week", 0.02, "<1 %/day"],
    ["Week", 0, "0 %/day"],
  ] as const)("%s at %d %% per hour reads %s", (label, ratePerHour, speed) => {
    const w = label === "5h" ? fiveHour() : week();
    expect(strip(label, w, lasting({ ratePerHour })).speed).toBe(speed);
  });

  it("keeps the curve inside the window and between 0 and 100 %", () => {
    const m = strip(
      "5h",
      fiveHour(),
      lasting({
        points: [point(3, -5), point(2, 130), point(0, 58)],
        endPct: 140,
      }),
    );
    expect(m.curve).toEqual([
      { t: 0, pct: 0 },
      { t: 0.1, pct: 100 },
      { t: 0.5, pct: 58 },
    ]);
    expect(m.end).toEqual({ t: 1, pct: 100 });
    const past = strip("5h", fiveHour({ resetsAt: NOW - H }), view({ outAt: NOW + H }));
    expect(past.curve.at(-1)).toEqual({ t: 1, pct: 58 });
    expect(past.outFrom).toBe(1);
  });

  it("a note takes the statement's place and leaves no forecast ahead", () => {
    const signIn = strip("5h", fiveHour(), view(), { auth: "expired" });
    expect(signIn).toMatchObject({
      note: "Sign in",
      stale: true,
      statement: null,
      end: null,
      outFrom: null,
    });
    expect(signIn.curve).toHaveLength(6);

    const old = fiveHour({ stale: true, receivedAt: NOW - 0.5 * H });
    const asOf = strip("5h", old, view({ asOf: NOW - 0.5 * H }));
    expect(asOf).toMatchObject({ note: "As of 13:30", stale: true, statement: null, end: null });

    const full = strip("5h", fiveHour({ usedPct: 100, stale: true }), view({ outAt: NOW }));
    expect(full).toMatchObject({ note: "As of 14:00", statement: null, outFrom: null });
  });

  it("the login warning hides nothing: statement, line ahead and band stay", () => {
    const login = strip("5h", fiveHour(), view(), { loginLeftMs: 2 * DAY });
    expect(login).toEqual({ ...strip("5h", fiveHour(), view()), note: "Login 2d" });
    expect(login).toMatchObject({
      statement: "Out 15:45",
      speed: "24 %/h",
      end: { t: 0.85, pct: 100 },
      outFrom: 0.85,
    });
    const lasts = strip("Week", week(), lasting(), { loginLeftMs: 59 * 60_000 });
    expect(lasts).toMatchObject({ note: "Login 59m", statement: "Lasts", end: { t: 1, pct: 73 } });
  });

  it("the login warning on stale data shows no forecast ahead", () => {
    const old = fiveHour({ stale: true, receivedAt: NOW - 0.5 * H });
    const m = strip("5h", old, view({ asOf: NOW - 0.5 * H }), { loginLeftMs: 2 * DAY });
    expect(m).toMatchObject({
      note: "Login 2d",
      stale: true,
      statement: null,
      end: null,
      outFrom: null,
    });
    expect(strip("5h", null, null, { loginLeftMs: 2 * DAY })).toMatchObject({
      note: "Login 2d",
      statement: null,
      curve: [],
    });
  });

  it("a window without data or a reset time has no curve", () => {
    const empty = { statement: null, speed: null, curve: [], end: null, outFrom: null };
    expect(strip("5h", null, null)).toMatchObject({ ...empty, note: "No data", stale: true });
    expect(strip("5h", null, null, { noWindow: true })).toMatchObject({
      ...empty,
      note: "No window",
      stale: false,
    });
    expect(strip("5h", null, null, { auth: "expired" })).toMatchObject({
      ...empty,
      note: "Sign in",
      stale: true,
    });
    const rolled = fiveHour({ usedPct: 0, resetsAt: null, rolledOver: true });
    expect(strip("5h", rolled, null)).toMatchObject({ ...empty, note: "New window" });
    expect(strip("5h", fiveHour({ resetsAt: null }), null)).toMatchObject({ ...empty, note: null });
  });
});
