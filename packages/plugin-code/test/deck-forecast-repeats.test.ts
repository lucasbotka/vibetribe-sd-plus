import { Hub } from "@vibetribe/hub";
import type { StatuslineEnvelope } from "@vibetribe/protocol";
import { describe, expect, it } from "vitest";
import type { DialView, KeyPlacement } from "../src/deck/keys";
import { deckHarness } from "./helpers";

const S = 1_000;
const M = 60 * S;
const H = 60 * M;
const D = 24 * H;
/** the 5-hour window under test starts here, the week three days earlier */
const START = 1_000 * H;
const RESET_5H = START + 5 * H;
const RESET_WEEK = START + 4 * D;

const dial = (column: number, view: DialView): KeyPlacement => ({
  id: `plus:dial:${column}`,
  role: "limitsDial",
  device: "plus",
  row: 0,
  column,
  controller: "Encoder",
  view,
});
const FIVE_HOUR = "plus:dial:1";
const WEEK = "plus:dial:2";

const statusline = (fiveHourPct: number, weekPct: number): StatuslineEnvelope => ({
  v: 1,
  kind: "statusline",
  source: { host: "win", os: "windows", distro: null, entrypoint: "cli" },
  session: { id: "s1", cwd: "C:\\p", pid: 7, hostSessionId: null },
  ts: 0,
  fiveHour: { usedPct: fiveHourPct, resetsAt: RESET_5H },
  sevenDay: { usedPct: weekPct, resetsAt: RESET_WEEK },
});

/**
 * A hub whose 5-hour window held `held` % from 60 to 75 minutes and stands at `last` % since
 * 100 minutes, with the week at 30 %.
 */
function hubWithReadings(held = 10, last = 15): Hub {
  const hub = new Hub();
  const usage = (atMin: number, fiveHourPct: number) =>
    hub.ingestUsage(
      {
        fiveHour: { usedPct: fiveHourPct, resetsAt: RESET_5H },
        sevenDay: { usedPct: 30, resetsAt: RESET_WEEK },
      },
      START + atMin * M,
    );
  usage(60, held);
  usage(75, held);
  usage(100, last);
  return hub;
}

describe("repeats of an unchanged reading", () => {
  it("one a second for a minute send no further image to a forecast dial that shows Lasts", () => {
    const hub = hubWithReadings();
    const { d, sentTo, svgOf } = deckHarness({ keys: [dial(1, 1), dial(2, 2)] });
    const first = START + 100 * M + 10 * S;
    for (let second = 0; second <= 60; second++) {
      const now = first + second * S;
      hub.ingest(statusline(15, 30), now);
      d.update(hub.state(now), [], now);
      d.tick(now);
      if (second === 0) expect([sentTo(FIVE_HOUR), sentTo(WEEK)]).toEqual([1, 1]);
    }
    const state = hub.state(first + 60 * S);
    expect(state.limits.fiveHour?.receivedAt).toBe(first + 60 * S);
    expect(state.limits.forecast.fiveHour?.asOf).toBe(first + 60 * S);
    expect(state.limits.forecast.sevenDay?.asOf).toBe(first + 60 * S);
    expect([sentTo(FIVE_HOUR), sentTo(WEEK)]).toEqual([1, 1]);
    expect(svgOf(FIVE_HOUR)).toMatch(/>Lasts<.*>10 %\/h</);
    expect(svgOf(WEEK)).toMatch(/>Lasts<.*>10 %\/day</);
  });

  it("one a second for a minute send at most 2 further images to a dial that shows an Out time at a steady speed", () => {
    const hub = hubWithReadings(40, 70);
    const { d, sentTo, svgOf } = deckHarness({ keys: [dial(1, 1)] });
    const first = START + 100 * M + 30 * S;
    const statements = new Set<string>();
    for (let second = 0; second <= 60; second++) {
      const now = first + second * S;
      hub.ingest(statusline(70, 30), now);
      d.update(hub.state(now), [], now);
      d.tick(now);
      if (second === 0) expect(sentTo(FIVE_HOUR)).toBe(1);
      statements.add(/>(Out \d\d:\d\d)<.*>60 %\/h</.exec(svgOf(FIVE_HOUR))?.[1] ?? "none");
    }
    const forecast = hub.state(first + 60 * S).limits.forecast.fiveHour;
    expect(forecast?.asOf).toBe(first + 60 * S);
    expect(forecast?.outAt).toBe(first + 60 * S + 30 * M);
    expect(statements.has("none")).toBe(false);
    expect(statements.size).toBe(2);
    expect(sentTo(FIVE_HOUR) - 1).toBeLessThanOrEqual(2);
  });

  it("redraw a forecast dial once the last reading has moved half a percent of the window", () => {
    const hub = hubWithReadings();
    const { d, sentTo } = deckHarness({ keys: [dial(1, 1), dial(2, 2)] });
    const first = START + 100 * M + 10 * S;
    for (let second = 0; second <= 150; second++) {
      const now = first + second * S;
      hub.ingest(statusline(15, 30), now);
      d.update(hub.state(now), [], now);
      d.tick(now);
    }
    expect([sentTo(FIVE_HOUR), sentTo(WEEK)]).toEqual([2, 1]);
  });

  it("a changed reading redraws both forecast dials at once", () => {
    const hub = hubWithReadings();
    const { d, sentTo } = deckHarness({ keys: [dial(1, 1), dial(2, 2)] });
    const first = START + 100 * M + 10 * S;
    hub.ingest(statusline(15, 30), first);
    d.update(hub.state(first), [], first);
    d.tick(first);
    hub.ingest(statusline(16, 31), first + S);
    d.update(hub.state(first + S), [], first + S);
    d.tick(first + S);
    expect([sentTo(FIVE_HOUR), sentTo(WEEK)]).toEqual([2, 2]);
  });
});
