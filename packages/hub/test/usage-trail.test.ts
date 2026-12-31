import type { SavedTrail } from "@vibetribe/core";
import type { StatuslineEnvelope } from "@vibetribe/protocol";
import { describe, expect, it } from "vitest";
import { Hub } from "../src/hub";
import { startHub } from "../src/runtime";
import { keepUsageTrail, parseUsageTrail, serializeUsageTrail } from "../src/usage/trail";

const M = 60_000;
const H = 60 * M;
/** the 5-hour window under test starts at T0 and resets at R */
const T0 = 1_000 * H;
const R = T0 + 5 * H;
const settle = () => new Promise((r) => setTimeout(r, 0));

const usage = (hub: Hub, atMin: number, usedPct: number, resetsAt = R): void =>
  hub.ingestUsage({ fiveHour: { usedPct, resetsAt } }, T0 + atMin * M);

const statusline = (usedPct: number): StatuslineEnvelope => ({
  v: 1,
  kind: "statusline",
  source: { host: "win", os: "windows", distro: null, entrypoint: "cli" },
  session: { id: "s1", cwd: "C:\\p", pid: 7, hostSessionId: null },
  ts: 0,
  fiveHour: { usedPct, resetsAt: R },
  sevenDay: null,
});

/** a trail point first read at `atMin` and last at `lastMin` */
const point = (atMin: number, usedPct: number, lastMin = atMin) => ({
  at: T0 + atMin * M,
  lastAt: T0 + lastMin * M,
  usedPct,
});
const trail: SavedTrail = { five_hour: { resetsAt: R, points: [point(60, 10), point(90, 20)] } };

/** A hub that keeps its trail in `file`, started at `atMin`. */
async function kept(file: { text: string | null }, atMin = 0) {
  const hub = new Hub();
  const lines: string[] = [];
  let writes = 0;
  await keepUsageTrail({
    hub,
    ports: {
      load: async () => file.text,
      save: async (text) => {
        writes++;
        file.text = text;
      },
    },
    now: () => T0 + atMin * M,
    log: (l) => lines.push(l),
  });
  return { hub, lines, writes: () => writes };
}

describe("the forecast in the hub's state", () => {
  it("is absent without a reading", () => {
    expect(new Hub().state(T0).limits.forecast).toEqual({ fiveHour: null, sevenDay: null });
  });

  it("follows endpoint and statusline readings", () => {
    const hub = new Hub();
    usage(hub, 60, 10);
    expect(hub.state(T0 + 60 * M).limits.forecast.fiveHour).toMatchObject({
      asOf: T0 + 60 * M,
      outAt: null,
      points: [point(60, 10)],
    });
    hub.ingest(statusline(20), T0 + 90 * M);
    hub.ingest(statusline(40), T0 + 120 * M);
    const f = hub.state(T0 + 121 * M).limits.forecast;
    expect(f.fiveHour?.points).toEqual([point(60, 10), point(90, 20), point(120, 40)]);
    expect(f.fiveHour?.ratePerHour).toBeCloseTo(40);
    expect(f.fiveHour?.outAt).toBe(T0 + 210 * M);
    expect(f.sevenDay).toBeNull();
    hub.ingestUsage({ sevenDay: { usedPct: 50, resetsAt: T0 + 5 * 24 * H } }, T0 + 122 * M);
    expect(hub.state(T0 + 122 * M).limits.forecast.sevenDay?.asOf).toBe(T0 + 122 * M);
  });

  it("ends with the window", () => {
    const hub = new Hub();
    usage(hub, 60, 10);
    expect(hub.state(R).limits.forecast.fiveHour).toBeNull();
  });
});

describe("the trail over a restart", () => {
  it("is back before the first reading, so the speed comes from the old trail", async () => {
    const file = { text: null as string | null };
    const before = (await kept(file)).hub;
    usage(before, 60, 10);
    await settle();
    usage(before, 90, 20);
    await settle();
    usage(before, 120, 40);
    await settle();
    const { hub } = await kept(file, 124);
    expect(hub.usageTrail().five_hour?.points).toHaveLength(3);
    usage(hub, 125, 40);
    const f = hub.state(T0 + 125 * M).limits.forecast.fiveHour;
    expect(f?.points).toEqual([point(60, 10), point(90, 20), point(120, 40, 125)]);
    expect(f?.ratePerHour).toBeCloseTo(40 - 20 / 3);
  });

  it("drops a window that has ended meanwhile and keeps the other", async () => {
    const week = { resetsAt: R + 24 * H, points: [point(30, 5)] };
    const file = { text: serializeUsageTrail({ ...trail, seven_day: week }) };
    const { hub, writes } = await kept(file, 301);
    expect(hub.usageTrail()).toEqual({ seven_day: week });
    usage(hub, 302, 1, R + 5 * H);
    await settle();
    expect(writes()).toBe(1);
    expect(parseUsageTrail(file.text)).toEqual({
      five_hour: { resetsAt: R + 5 * H, points: [point(302, 1)] },
      seven_day: week,
    });
  });

  it("startHub restores it before the cached reading is taken in", async () => {
    const running = await startHub({
      port: 0,
      token: "t",
      sources: [],
      now: () => T0 + 121 * M,
      usage: {
        refresher: { request: async () => false } as never,
        ports: {
          readCredentials: async () => null,
          fetchUsage: async () => ({ kind: "error", message: "unused" }),
          loadCache: async () => ({
            input: { fiveHour: { usedPct: 40, resetsAt: R } },
            at: T0 + 120 * M,
          }),
          saveCache: async () => {},
        },
      },
      usageTrail: { load: async () => serializeUsageTrail(trail), save: async () => {} },
    });
    try {
      const f = running.hub.state(T0 + 121 * M).limits.forecast.fiveHour;
      expect(f?.points).toEqual([point(60, 10), point(90, 20), point(120, 40)]);
    } finally {
      await running.stop();
    }
  });
});

describe("the trail file", () => {
  it("holds times and percentages only", async () => {
    const file = { text: null as string | null };
    const { hub } = await kept(file);
    hub.ingest(statusline(10), T0 + 60 * M);
    await settle();
    expect(JSON.parse(file.text ?? "")).toEqual({
      v: 1,
      windows: {
        five_hour: {
          resetsAt: R,
          points: [{ at: T0 + 60 * M, lastAt: T0 + 60 * M, usedPct: 10 }],
        },
      },
    });
  });

  it("is not rewritten for repeats of a reading, only once they are 15 minutes on", async () => {
    const file = { text: null as string | null };
    const { hub, writes } = await kept(file);
    usage(hub, 60, 10);
    await settle();
    expect(writes()).toBe(1);
    for (let second = 1; second <= 60; second++) {
      hub.ingest(statusline(10), T0 + 60 * M + second * 1_000);
      await settle();
    }
    expect(hub.usageTrail().five_hour?.points).toEqual([point(60, 10, 61)]);
    expect(writes()).toBe(1);
    expect(parseUsageTrail(file.text ?? "")?.five_hour?.points).toEqual([point(60, 10)]);
    hub.ingest(statusline(10), T0 + 75 * M + 20_000);
    await settle();
    expect(writes()).toBe(2);
    expect(parseUsageTrail(file.text ?? "")?.five_hour?.points).toEqual([
      { at: T0 + 60 * M, lastAt: T0 + 75 * M + 20_000, usedPct: 10 },
    ]);
    hub.ingest(statusline(10), T0 + 89 * M);
    await settle();
    expect(writes()).toBe(2);
  });

  it("is written when the trail changes and not otherwise", async () => {
    const file = { text: null as string | null };
    const { hub, writes } = await kept(file);
    hub.tick(T0);
    hub.markError("usage", "HTTP 429");
    await settle();
    expect(writes()).toBe(0);
    usage(hub, 60, 10);
    await settle();
    expect(writes()).toBe(1);
    usage(hub, 65, 10);
    hub.ingest(statusline(10), T0 + 66 * M);
    await settle();
    expect(writes()).toBe(1);
    usage(hub, 70, 11);
    await settle();
    expect(writes()).toBe(2);
  });

  it("is not rewritten after a restart without a change", async () => {
    const { hub, writes } = await kept({ text: serializeUsageTrail(trail) }, 100);
    usage(hub, 101, 20);
    await settle();
    expect(writes()).toBe(0);
  });

  it("skips unreadable entries and refuses another form", () => {
    const good = { at: 1, lastAt: 5, usedPct: 10 };
    const text = JSON.stringify({
      v: 1,
      windows: {
        five_hour: {
          resetsAt: R,
          points: [
            good,
            null,
            7,
            { ...good, at: "now" },
            { at: 2, lastAt: 2 },
            { at: 2, usedPct: 10 },
            { ...good, lastAt: "later" },
            { ...good, lastAt: null },
            { ...good, lastAt: 0 },
            { ...good, title: "x" },
          ],
        },
        seven_day: { resetsAt: "soon", points: [good] },
        another: { resetsAt: R, points: [good] },
      },
    });
    expect(parseUsageTrail(text)).toEqual({ five_hour: { resetsAt: R, points: [good, good] } });
    expect(parseUsageTrail('{"v":1,"windows":{"five_hour":{"resetsAt":1}}}')).toEqual({});
    for (const bad of ["", "{", "[]", '{"v":2,"windows":{}}', '{"v":1}', '{"v":1,"windows":[]}'])
      expect(parseUsageTrail(bad)).toBeNull();
  });

  it("logs a corrupt file once and runs on", async () => {
    const file = { text: "{" as string | null };
    const { hub, lines } = await kept(file);
    usage(hub, 60, 10);
    await settle();
    usage(hub, 90, 20);
    await settle();
    expect(lines).toEqual(["usage trail file ignored: unreadable content"]);
    expect(parseUsageTrail(file.text ?? "")).toEqual(trail);
  });
});
