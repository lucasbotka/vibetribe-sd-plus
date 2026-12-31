import type { SessionView } from "@vibetribe/core";
import { describe, expect, it } from "vitest";
import type { KeyPlacement } from "../src/deck/keys";
import { SessionDials } from "../src/deck/session-dials";
import { T0, waiting } from "./helpers";

const dial = (id: string, role: KeyPlacement["role"] = "sessionsDial"): KeyPlacement => ({
  id,
  role,
  device: "plus",
  row: 0,
  column: 0,
  controller: "Encoder",
});
const VIEWS: SessionView[] = ["a", "b", "c", "d"].map((id, i) => waiting(id, T0 - 100 + i));

const setup = (...dials: KeyPlacement[]) => {
  const d = new SessionDials();
  for (const p of dials) d.appeared(p);
  const shown = (now = T0, views = VIEWS) =>
    Object.fromEntries(
      [...d.current(now, views)].map(([id, c]) => [id, c && `${c.session.title} ${c.index}`]),
    );
  return { d, shown };
};

describe("SessionDials", () => {
  it("each sessions dial selects on its own; other keys and dials have no selection", () => {
    const { d, shown } = setup(
      dial("x"),
      dial("y"),
      dial("limits", "limitsDial"),
      dial("k", "slot"),
    );
    expect(shown()).toEqual({ x: "a 1", y: "a 1" });
    expect(d.turn("x", 1, T0, VIEWS)).toBe(true);
    expect(d.turn("x", 1, T0, VIEWS)).toBe(true);
    expect(d.turn("y", 1, T0, VIEWS)).toBe(true);
    expect(shown()).toEqual({ x: "c 3", y: "b 2" });
    for (const id of ["limits", "k", "gone"]) expect(d.turn(id, 1, T0, VIEWS), id).toBe(false);
  });

  it("one rotation event is one step, whatever its ticks; none and a broken count turn nothing", () => {
    const { d, shown } = setup(dial("x"));
    d.turn("x", 5, T0, VIEWS);
    expect(shown()).toEqual({ x: "b 2" });
    d.turn("x", 2, T0, VIEWS);
    d.turn("x", -7, T0, VIEWS);
    expect(shown()).toEqual({ x: "b 2" });
    for (const ticks of [0, Number.NaN]) expect(d.turn("x", ticks, T0 + 14_000, VIEWS)).toBe(false);
    expect(shown(T0 + 15_000)).toEqual({ x: "a 1" });
  });

  it("holds the session it is given on that dial only", () => {
    const { d, shown } = setup(dial("x"), dial("y"));
    d.hold("x", VIEWS[2]?.id ?? "", T0, VIEWS);
    d.hold("gone", VIEWS[2]?.id ?? "", T0, VIEWS);
    expect(shown()).toEqual({ x: "c 3", y: "a 1" });
  });

  it("a dial that left starts without a selection when it comes back", () => {
    const { d, shown } = setup(dial("x"), dial("y"));
    d.turn("x", 1, T0, VIEWS);
    d.turn("y", 1, T0, VIEWS);
    d.forget("x");
    expect(shown()).toEqual({ y: "b 2" });
    expect(d.turn("x", 1, T0, VIEWS)).toBe(false);
    d.appeared(dial("x"));
    expect(shown()).toEqual({ x: "a 1", y: "b 2" });
  });

  it("without sessions every dial shows none", () => {
    const { d, shown } = setup(dial("x"));
    d.turn("x", 1, T0, []);
    expect(shown(T0, [])).toEqual({ x: null });
  });
});
