import type { ForecastView, WindowView } from "@vibetribe/core";
import { describe, expect, it } from "vitest";
import { contentSignature } from "../src/deck/frame";
import type { DialView, KeyPlacement } from "../src/deck/keys";
import { stripFor } from "../src/deck/strips";
import type { TileContext } from "../src/deck/tiles";
import { deckHarness, hubState, T0 } from "./helpers";

const HOUR = 3_600_000;

const dial = (
  column: number,
  view?: DialView,
  role: KeyPlacement["role"] = "limitsDial",
): KeyPlacement => ({
  id: `plus:dial:${column}`,
  role,
  device: "plus",
  row: 0,
  column,
  controller: "Encoder",
  ...(view === undefined ? {} : { view }),
});
const A = "plus:dial:0";
const B = "plus:dial:1";

const window = (id: WindowView["id"], usedPct: number, resetsAt: number): WindowView => ({
  id,
  usedPct,
  resetsAt,
  pacePct: 30,
  aheadOfPlan: false,
  level: "neutral",
  stale: false,
  receivedAt: T0,
  rolledOver: false,
});

const forecast = (over: Partial<ForecastView> = {}): ForecastView => ({
  asOf: T0,
  ratePerHour: 24,
  outAt: null,
  endPct: 66,
  points: [{ at: T0 - HOUR, lastAt: T0 - HOUR, usedPct: 18 }],
  ...over,
});

const limits = (over: Partial<ReturnType<typeof hubState>["limits"]> = {}) =>
  hubState({
    now: T0,
    limits: {
      ...hubState().limits,
      fiveHour: window("five_hour", 42, T0 + HOUR),
      sevenDay: window("seven_day", 18, T0 + 48 * HOUR),
      forecast: { fiveHour: forecast(), sevenDay: forecast({ ratePerHour: 0.5, endPct: 42 }) },
      ...over,
    },
  });

/** What the strip says: `limits` shows both windows, a forecast its graph under one label. */
const shown = (svg: string) => ({
  graph: svg.includes('id="vt-graph"'),
  fiveHour: svg.includes(">5h<"),
  week: svg.includes(">Week<"),
});
const LIMITS = { graph: false, fiveHour: true, week: true };
const FORECAST_5H = { graph: true, fiveHour: true, week: false };
const FORECAST_WEEK = { graph: true, fiveHour: false, week: true };

const types = (cmds: { type: string }[]) => cmds.map((c) => c.type);

describe("the views of the limits dial", () => {
  const ctx = (viewOf?: TileContext["viewOf"]): TileContext => ({
    now: T0,
    animated: new Set(),
    slotIds: [],
    inbox: { summary: { top: null, waitingCount: 0, overflowCount: 0 }, cycle: null },
    timeZone: "UTC",
    ...(viewOf ? { viewOf } : {}),
  });

  it("shows both limits, the 5-hour forecast or the weekly forecast", () => {
    const tile = (view: DialView) =>
      stripFor(
        dial(1),
        limits(),
        ctx(() => view),
      );
    expect(tile(0)).toMatchObject({ kind: "limits", fiveHour: { label: "5h", usedPct: 42 } });
    expect(tile(1)).toMatchObject({ kind: "forecast", label: "5h", speed: "24 %/h" });
    expect(tile(2)).toMatchObject({ kind: "forecast", label: "Week", speed: "12 %/day" });
    expect(stripFor(dial(1), limits(), ctx())).toMatchObject({ kind: "limits" });
  });

  it("asks only for the view of the dial it draws; other dials have none", () => {
    const asked: string[] = [];
    const viewOf = (id: string): DialView => {
      asked.push(id);
      return 2;
    };
    expect(stripFor(dial(2, undefined, "extra"), limits(), ctx(viewOf))?.kind).toBe("extra");
    expect(stripFor(dial(3, undefined, "status"), limits(), ctx(viewOf))?.kind).toBe("status");
    expect(stripFor(dial(1), limits(), ctx(viewOf))?.kind).toBe("forecast");
    expect(asked).toEqual(["plus:dial:1"]);
  });

  it("a forecast view carries the limit tile's note, with the statement gone", () => {
    const signedOut = stripFor(
      dial(1),
      limits({ auth: "expired" }),
      ctx(() => 1),
    );
    expect(signedOut).toMatchObject({ kind: "forecast", note: "Sign in", statement: null });
  });
});

describe("turning the limits dial", () => {
  it("a dial appears on its saved view, on the limits view without one", () => {
    const { d, svgOf } = deckHarness({ keys: [dial(0), dial(1, 1), dial(2, 2)] });
    d.update(limits(), [], T0);
    d.tick(T0);
    expect(shown(svgOf(A))).toEqual(LIMITS);
    expect(shown(svgOf(B))).toEqual(FORECAST_5H);
    expect(shown(svgOf("plus:dial:2"))).toEqual(FORECAST_WEEK);
  });

  it("a turn changes only the turned dial and asks to save its view", () => {
    const { d, svgOf, sentTo } = deckHarness({ keys: [dial(0), dial(1, 2)] });
    d.update(limits(), [], T0);
    d.tick(T0);
    expect(d.turn(A, 1, T0 + 10)).toEqual([{ type: "save_view", keyId: A, view: 1 }]);
    d.tick(T0 + 10);
    expect(shown(svgOf(A))).toEqual(FORECAST_5H);
    expect(shown(svgOf(B))).toEqual(FORECAST_WEEK);
    expect([sentTo(A), sentTo(B)]).toEqual([2, 1]);
    expect(d.turn(B, -1, T0 + 20)).toEqual([{ type: "save_view", keyId: B, view: 1 }]);
    d.tick(T0 + 20);
    expect([sentTo(A), sentTo(B)]).toEqual([2, 2]);
    expect(shown(svgOf(B))).toEqual(FORECAST_5H);
  });

  it("wraps around forward and back; several ticks are one step, none is nothing", () => {
    const { d, svgOf, sentTo } = deckHarness({ keys: [dial(0, 2)] });
    d.update(limits(), [], T0);
    d.tick(T0);
    const turn = (ticks: number) => d.turn(A, ticks, T0 + 10).map((c) => "view" in c && c.view);
    expect(turn(1)).toEqual([0]);
    d.tick(T0 + 10);
    expect(shown(svgOf(A))).toEqual(LIMITS);
    expect(turn(-1)).toEqual([2]);
    d.tick(T0 + 10);
    expect(shown(svgOf(A))).toEqual(FORECAST_WEEK);
    expect(turn(-4)).toEqual([1]);
    expect(turn(7)).toEqual([2]);
    const sent = sentTo(A);
    expect(turn(0)).toEqual([]);
    d.tick(T0 + 10);
    expect(sentTo(A)).toBe(sent);
    expect(shown(svgOf(A))).toEqual(FORECAST_WEEK);
  });

  it("a turn of an extra dial, a status dial, a key or an unknown id does nothing", () => {
    const key = { id: "plus:0:0", role: "limit5h", device: "plus", row: 0, column: 0 } as const;
    const others = [dial(2, undefined, "extra"), dial(3, undefined, "status"), key];
    const { d, sends } = deckHarness({ keys: [dial(1), ...others] });
    d.update(limits(), [], T0);
    d.tick(T0);
    const before = sends.length;
    for (const id of [...others.map((k) => k.id), "gone"]) {
      expect(d.turn(id, 1, T0 + 10)).toEqual([]);
      expect(d.turn(id, -1, T0 + 10)).toEqual([]);
    }
    d.tick(T0 + 10);
    expect(sends).toHaveLength(before);
  });

  it("a dial that disappears is forgotten: it comes back on the view its settings name", () => {
    const { d, svgOf } = deckHarness({ keys: [dial(0)] });
    d.update(limits(), [], T0);
    d.turn(A, 1, T0);
    d.tick(T0);
    expect(shown(svgOf(A))).toEqual(FORECAST_5H);
    d.keyDisappeared(A, T0 + 100);
    expect(d.turn(A, 1, T0 + 150)).toEqual([]);
    d.keyAppeared(dial(0, 2), T0 + 200);
    d.tick(T0 + 1_200);
    expect(shown(svgOf(A))).toEqual(FORECAST_WEEK);
    d.keyDisappeared(A, T0 + 1_300);
    d.keyAppeared(dial(0), T0 + 1_400);
    d.tick(T0 + 2_400);
    expect(shown(svgOf(A))).toEqual(LIMITS);
  });

  it("turns before the first hub state too", () => {
    const { d, svgOf } = deckHarness({ keys: [dial(0)] });
    expect(d.turn(A, 1, T0)).toEqual([{ type: "save_view", keyId: A, view: 1 }]);
    d.update(limits(), [], T0 + 10);
    d.tick(T0 + 10);
    expect(shown(svgOf(A))).toEqual(FORECAST_5H);
  });

  it("a press does the same on a forecast view: reload, or sign in when signed out", () => {
    for (const view of [1, 2] as const) {
      const { d } = deckHarness({ keys: [dial(0, view)] });
      d.update(limits(), [], T0);
      d.tick(T0);
      expect(types(d.press(A, "short", T0))).toEqual(["refresh_usage"]);
      expect(types(d.press(A, "long", T0))).toEqual([]);
      d.update(limits({ auth: "expired" }), [], T0);
      expect(types(d.press(A, "short", T0))).toEqual(["open_sign_in"]);
      expect(types(d.press(A, "long", T0))).toEqual(["open_sign_in"]);
    }
  });
});

describe("frames of a forecast view", () => {
  it("only the note is a clock; statement, speed, level and graph are state", () => {
    const tile = stripFor(dial(1), limits(), {
      now: T0,
      animated: new Set(),
      slotIds: [],
      inbox: { summary: { top: null, waitingCount: 0, overflowCount: 0 }, cycle: null },
      viewOf: () => 1,
    });
    if (tile?.kind !== "forecast") throw new Error("no forecast tile");
    const sig = contentSignature(tile);
    expect(contentSignature({ ...tile, note: "Login 2d" })).toBe(sig);
    expect(contentSignature({ ...tile, statement: "Out 16:05" })).not.toBe(sig);
    expect(contentSignature({ ...tile, speed: "25 %/h" })).not.toBe(sig);
    expect(contentSignature({ ...tile, level: "amber" })).not.toBe(sig);
    expect(contentSignature({ ...tile, stale: true })).not.toBe(sig);
    expect(contentSignature({ ...tile, label: "Week" })).not.toBe(sig);
    expect(contentSignature({ ...tile, curve: [...tile.curve, { t: 1, pct: 50 }] })).not.toBe(sig);
    expect(contentSignature({ ...tile, end: null })).not.toBe(sig);
    expect(contentSignature({ ...tile, outFrom: 0.9 })).not.toBe(sig);
  });

  it("a forecast view gets no further image while the hub state stays the same", () => {
    const { d, sentTo } = deckHarness({ keys: [dial(0), dial(1, 1), dial(2, 2)] });
    const state = limits();
    d.update(state, [], T0);
    d.tick(T0);
    for (let ms = 250; ms <= 20 * 60_000; ms += ms < 10_000 ? 250 : 1_000) {
      if (ms % 1_000 === 0) d.update(state, [], T0 + ms);
      d.tick(T0 + ms);
    }
    expect(sentTo(B)).toBe(1);
    expect(sentTo("plus:dial:2")).toBe(1);
    // the limits view next to them counts its reset time down
    expect(sentTo(A)).toBeGreaterThan(10);
  });

  it("a turn is a state frame: it is sent ahead of clocks waiting for the budget", () => {
    const keys = [dial(0), ...[1, 2, 3].map((c) => dial(c))];
    const { d, sends } = deckHarness({ keys, max: 2 });
    d.update(limits(), [], T0);
    d.tick(T0);
    d.tick(T0 + 1_000);
    expect(sends).toHaveLength(4);
    d.turn("plus:dial:3", 1, T0 + 61_000);
    d.tick(T0 + 61_000);
    expect(sends).toHaveLength(6);
    expect(sends[4]?.id).toBe("plus:dial:3");
  });

  it("a new reading redraws a forecast view once", () => {
    const { d, sentTo } = deckHarness({ keys: [dial(1, 1)] });
    d.update(limits(), [], T0);
    d.tick(T0);
    const next = limits({
      fiveHour: window("five_hour", 47, T0 + HOUR),
      forecast: { fiveHour: forecast({ asOf: T0 + 5_000, ratePerHour: 30 }), sevenDay: null },
    });
    d.update(next, [], T0 + 5_000);
    d.tick(T0 + 5_000);
    d.tick(T0 + 6_000);
    expect(sentTo(B)).toBe(2);
  });
});
