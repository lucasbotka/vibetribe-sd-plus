import { describe, expect, it } from "vitest";
import type { KeyPlacement } from "../src/deck/keys";
import { DialViews, savedView } from "../src/deck/views";

const dial = (id: string, over: Partial<KeyPlacement> = {}): KeyPlacement => ({
  id,
  role: "limitsDial",
  device: "plus",
  row: 0,
  column: 1,
  controller: "Encoder",
  ...over,
});

describe("savedView", () => {
  it("reads the views 0 to 2 from the settings key view", () => {
    expect([0, 1, 2].map((view) => savedView({ view }))).toEqual([0, 1, 2]);
    expect(savedView({ view: 2, other: "kept apart" })).toBe(2);
  });

  it("anything but an integer 0 to 2 is view 0", () => {
    const invalid: unknown[] = [
      undefined,
      null,
      {},
      "1",
      7,
      [2],
      { view: "1" },
      { view: 3 },
      { view: -1 },
      { view: 1.5 },
      { view: Number.NaN },
      { view: null },
      { view: true },
      { view: [1] },
      { View: 2 },
    ];
    for (const settings of invalid) expect(savedView(settings), JSON.stringify(settings)).toBe(0);
  });
});

describe("DialViews", () => {
  it("a limits dial starts on the view it appeared with, on the limits view without one", () => {
    const views = new DialViews();
    views.appeared(dial("a", { view: 2 }));
    views.appeared(dial("b"));
    expect([views.of("a"), views.of("b"), views.of("unknown")]).toEqual([2, 0, 0]);
  });

  it("one rotation event is one step forward or back, whatever its ticks, and wraps around", () => {
    const views = new DialViews();
    views.appeared(dial("a"));
    expect(views.turn("a", 1)).toBe(1);
    expect(views.turn("a", 5)).toBe(2);
    expect(views.turn("a", 1)).toBe(0);
    expect(views.turn("a", -1)).toBe(2);
    expect(views.turn("a", -9)).toBe(1);
    expect(views.turn("a", -1)).toBe(0);
    expect(views.of("a")).toBe(0);
  });

  it("no ticks, a broken tick count, another role and an unknown id turn nothing", () => {
    const views = new DialViews();
    views.appeared(dial("a", { view: 1 }));
    views.appeared(dial("extra", { role: "extra", view: 2 }));
    views.appeared(dial("status", { role: "status" }));
    expect(views.turn("a", 0)).toBeNull();
    expect(views.turn("a", Number.NaN)).toBeNull();
    expect(views.turn("extra", 1)).toBeNull();
    expect(views.turn("status", -1)).toBeNull();
    expect(views.turn("unknown", 1)).toBeNull();
    expect([views.of("a"), views.of("extra")]).toEqual([1, 0]);
  });

  it("each dial keeps its own view; a forgotten dial starts again from what it appears with", () => {
    const views = new DialViews();
    views.appeared(dial("a"));
    views.appeared(dial("b", { view: 2 }));
    views.turn("a", 1);
    expect([views.of("a"), views.of("b")]).toEqual([1, 2]);
    views.forget("a");
    expect(views.turn("a", 1)).toBeNull();
    views.appeared(dial("a", { view: 2 }));
    expect(views.of("a")).toBe(2);
    views.appeared(dial("a", { view: 1 }));
    expect(views.of("a")).toBe(1);
  });
});
