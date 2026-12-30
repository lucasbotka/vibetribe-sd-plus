import { describe, expect, it } from "vitest";
import { sessionView } from "../scripts/samples";
import { runSeconds } from "../src/clock";
import { slotTile } from "../src/sessions/fromCore";
import { renderSession } from "../src/sessions/render";

const NOW = 10_000_000_000;
const breath = () => ({ level: 1, clockAt: NOW });
const svg = (
  ms: number | undefined,
  over = {},
  variant: "comfortable" | "compact" = "comfortable",
) =>
  renderSession(
    slotTile(
      {
        ...sessionView,
        state: "working",
        ...(ms === undefined ? {} : { workingSince: NOW - ms }),
        ...over,
      },
      { now: NOW, animated: false, breath },
    ),
    { variant },
  );
const clock = (s: string): string | undefined => /id="vt-clock"[^>]*>([^<]*)</.exec(s)?.[1];

describe("running time on a working key", () => {
  it("moves every 10 s in the first minute, then to the second (shown as minutes)", () => {
    expect([0, 9_999, 10_000, 59_999, 60_000, 61_500].map((ms) => runSeconds(0, ms))).toEqual([
      0, 0, 10, 50, 60, 61,
    ]);
    expect(runSeconds(5_000, 0)).toBe(0);
  });

  it.each(["comfortable", "compact"] as const)("%s: shows it in the clock's place", (variant) => {
    expect(clock(svg(25_000, {}, variant))).toBe("20");
    expect(clock(svg(12 * 60_000, {}, variant))).toBe("12");
    expect(clock(svg(65 * 60_000, {}, variant))).toBe("1:05");
  });

  it("gives its place to the number of background jobs", () => {
    const jobs = (stale: boolean) => ({
      background: { count: 2, kinds: { shell: 2, agent: 0, monitor: 0, other: 0 }, stale },
    });
    for (const [stale, shown] of [
      [false, "2"],
      [true, "?"],
    ] as const) {
      const s = svg(12 * 60_000, jobs(stale));
      expect(/id="vt-bg-count"[^>]*>([^<]*)</.exec(s)?.[1]).toBe(shown);
      expect(clock(s)).toBeUndefined();
    }
  });

  it("an unknown start or another state shows no clock", () => {
    expect(clock(svg(undefined))).toBeUndefined();
    expect(clock(svg(60_000, { state: "idle" }))).toBeUndefined();
  });
});
