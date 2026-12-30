import { afterEach, describe, expect, it } from "vitest";
import { type RunningVibeTribe, startVibeTribe } from "../src/compose";
import type { DialView, KeyPlacement } from "../src/deck/keys";
import { MemorySurface } from "../src/memory-surface";
import { svgFromDataUrl } from "./helpers";

let app: RunningVibeTribe | null = null;
afterEach(async () => {
  await app?.stop();
  app = null;
});

const dial = (id: string, column: number, view?: DialView): KeyPlacement => ({
  id,
  role: "limitsDial",
  device: "plus",
  row: 0,
  column,
  controller: "Encoder",
  ...(view === undefined ? {} : { view }),
});

const start = async (surface: MemorySurface, lines: string[] = []) => {
  app = await startVibeTribe({
    surface,
    hub: { port: 0, token: "t", sources: [], usage: null },
    log: (l) => lines.push(l),
    // far apart: only the test's own calls draw
    tickMs: 600_000,
    timeZone: "UTC",
  });
  return app;
};

/** Which view a strip image shows: a forecast draws its graph under one label. */
const viewOn = (surface: MemorySurface, id: string): string => {
  const svg = svgFromDataUrl(surface.strips.get(id) ?? "") ?? "";
  if (!svg.includes('id="vt-graph"')) return svg.includes(">Week<") ? "limits" : "none";
  return svg.includes(">Week<") ? "week" : "5h";
};

describe("turning the limits dial", () => {
  it("writes the new view into that dial's settings and leaves the other dial alone", async () => {
    const surface = new MemorySurface();
    const running = await start(surface);
    running.keyAppeared(dial("a", 1));
    running.keyAppeared(dial("b", 2, 2));
    running.turn("a", 1);
    expect([...surface.settings]).toEqual([["a", { view: 1 }]]);
    running.turn("a", 4);
    running.turn("b", -1);
    expect([...surface.settings]).toEqual([
      ["a", { view: 2 }],
      ["b", { view: 1 }],
    ]);
    running.turn("a", 1);
    expect(surface.settings.get("a")).toEqual({ view: 0 });
    running.deck.tick(Date.now());
    expect([viewOn(surface, "a"), viewOn(surface, "b")]).toEqual(["limits", "5h"]);
  });

  it("no ticks, an extra or status dial and an unknown id write nothing", async () => {
    const surface = new MemorySurface();
    const running = await start(surface);
    running.keyAppeared(dial("a", 1));
    running.keyAppeared({ ...dial("extra", 2), role: "extra" });
    running.keyAppeared({ ...dial("status", 3), role: "status" });
    running.turn("a", 0);
    running.turn("extra", 1);
    running.turn("status", -1);
    running.turn("gone", 1);
    expect(surface.settings.size).toBe(0);
  });

  it("a write that fails is logged and the dial stays on the new view", async () => {
    class Refusing extends MemorySurface {
      override setSettings(): void {
        throw new TypeError("no settings");
      }
    }
    const surface = new Refusing();
    const lines: string[] = [];
    const running = await start(surface, lines);
    running.keyAppeared(dial("a", 1));
    expect(() => running.turn("a", 1)).not.toThrow();
    expect(lines).toContain("save_view failed: TypeError: no settings");
    running.deck.tick(Date.now());
    expect(viewOn(surface, "a")).toBe("5h");
    running.turn("a", 1);
    running.deck.tick(Date.now() + 1_000);
    expect(viewOn(surface, "a")).toBe("week");
  });

  it("a dial that left and comes back shows the view its settings name now", async () => {
    const surface = new MemorySurface();
    const running = await start(surface);
    running.keyAppeared(dial("a", 1));
    running.turn("a", 1);
    running.keyDisappeared("a");
    running.keyAppeared(dial("a", 1, 2));
    running.deck.tick(Date.now());
    expect(viewOn(surface, "a")).toBe("week");
  });

  it("does nothing after stop", async () => {
    const surface = new MemorySurface();
    const running = await start(surface);
    running.keyAppeared(dial("a", 1));
    await running.stop();
    running.turn("a", 1);
    expect(surface.settings.size).toBe(0);
  });
});
