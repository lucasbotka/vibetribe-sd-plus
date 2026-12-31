import { describe, expect, it } from "vitest";
import { SELECTION_MS, SessionSelection } from "../src/selection";
import type { SessionView } from "../src/types";
import { view } from "./helpers";

const T0 = 1_000_000;

/** Waiting sessions in this order: each one waits longer than the next. */
const list = (...ids: string[]): SessionView[] =>
  ids.map((id, i) => view({ id, state: "needs_input", episodeSince: i, episodeSeen: false }));

const shown = (s: SessionSelection, now: number, views: SessionView[]): string | null => {
  const current = s.current(now, views);
  return current && `${current.session.id} ${current.index}/${current.total}`;
};

/** A selection on the session `turns` steps down the list, made at T0. */
const selectedAt = (turns: number, views: SessionView[]): SessionSelection => {
  const s = new SessionSelection();
  for (let i = 0; i < turns; i++) s.turn(T0, 1, views);
  return s;
};

describe("SessionSelection without a selection", () => {
  it("is on the most urgent session of all, whatever the order of the input", () => {
    const s = new SessionSelection();
    const views = [
      view({ id: "idle", state: "idle" }),
      view({ id: "offline", state: "no_signal" }),
      view({ id: "asks", state: "needs_permission", episodeSince: 5, episodeSeen: true }),
      view({ id: "works", state: "working" }),
    ];
    const before = views.map((v) => v.id);
    expect(shown(s, T0, views)).toBe("asks 1/4");
    expect(views.map((v) => v.id)).toEqual(before);
  });

  it("follows the top of the list when another session becomes the most urgent", () => {
    const s = new SessionSelection();
    expect(shown(s, T0, list("a", "b"))).toBe("a 1/2");
    expect(shown(s, T0 + 1, list("b", "a"))).toBe("b 1/2");
  });

  it("is nothing without sessions, and turning or holding there selects nothing", () => {
    const s = new SessionSelection();
    expect(s.current(T0, [])).toBeNull();
    s.turn(T0, 1, []);
    s.hold(T0, "a", []);
    expect(s.current(T0, [])).toBeNull();
    expect(shown(s, T0 + 1, list("a", "b"))).toBe("a 1/2");
    expect(shown(s, T0 + 2, list("b", "a"))).toBe("b 1/2");
  });
});

describe("SessionSelection.turn", () => {
  const abc = list("a", "b", "c");

  it("steps through the list and stops at both ends", () => {
    const s = new SessionSelection();
    const turn = (step: 1 | -1) => {
      s.turn(T0, step, abc);
      return shown(s, T0, abc);
    };
    expect([turn(1), turn(1), turn(1), turn(1)]).toEqual(["b 2/3", "c 3/3", "c 3/3", "c 3/3"]);
    expect([turn(-1), turn(-1), turn(-1)]).toEqual(["b 2/3", "a 1/3", "a 1/3"]);
    expect(turn(1)).toBe("b 2/3");
  });

  it("counts from the selected session's place in the list of now", () => {
    const s = selectedAt(1, abc);
    s.turn(T0 + 1, 1, list("b", "a", "c", "d"));
    expect(shown(s, T0 + 1, list("b", "a", "c", "d"))).toBe("a 2/4");
  });

  it("starts from the most urgent session once the selection is over", () => {
    const s = selectedAt(2, abc);
    s.turn(T0 + SELECTION_MS, 1, abc);
    expect(shown(s, T0 + SELECTION_MS, abc)).toBe("b 2/3");
  });
});

describe("SessionSelection while the list changes", () => {
  it("follows the session, not its place", () => {
    const s = selectedAt(1, list("a", "b", "c"));
    expect(shown(s, T0 + 1, list("a", "b", "c"))).toBe("b 2/3");
    expect(shown(s, T0 + 2, list("a", "c", "d", "b"))).toBe("b 4/4");
    expect(shown(s, T0 + 3, list("b", "a"))).toBe("b 1/2");
  });

  it("a selected session that left gives way to the one now at its place, which stays selected", () => {
    const s = selectedAt(1, list("a", "b", "c", "d"));
    expect(shown(s, T0 + 1, list("a", "c", "d"))).toBe("c 2/3");
    expect(shown(s, T0 + 2, list("c", "a", "d"))).toBe("c 1/3");
  });

  it("takes the place the session had last, not the one it was selected at", () => {
    const s = selectedAt(1, list("a", "b", "c", "d"));
    expect(shown(s, T0 + 1, list("b", "a", "c", "d"))).toBe("b 1/4");
    expect(shown(s, T0 + 2, list("a", "c", "d"))).toBe("a 1/3");
  });

  it("the last session of the list follows one that left from the end", () => {
    const s = selectedAt(2, list("a", "b", "c"));
    expect(shown(s, T0 + 1, list("a", "b"))).toBe("b 2/2");
    expect(shown(s, T0 + 2, list("b", "a"))).toBe("b 1/2");
  });

  it("a turn right after the session left counts from its replacement", () => {
    const s = selectedAt(1, list("a", "b", "c", "d"));
    s.turn(T0 + 1, 1, list("a", "c", "d"));
    expect(shown(s, T0 + 1, list("a", "c", "d"))).toBe("d 3/3");
  });

  it("the only session leaves: nothing is shown and the selection is gone", () => {
    const s = selectedAt(1, list("a"));
    expect(s.current(T0 + 1, [])).toBeNull();
    expect(shown(s, T0 + 2, list("x", "y"))).toBe("x 1/2");
    expect(shown(s, T0 + 3, list("y", "x"))).toBe("y 1/2");
  });

  it("a replacement ends with the selection it took over", () => {
    const s = selectedAt(1, list("a", "b", "c"));
    expect(shown(s, T0 + 10_000, list("a", "c"))).toBe("c 2/2");
    expect(shown(s, T0 + SELECTION_MS - 1, list("a", "c"))).toBe("c 2/2");
    expect(shown(s, T0 + SELECTION_MS, list("a", "c"))).toBe("a 1/2");
  });
});

describe("the end of a selection", () => {
  const abc = list("a", "b", "c");

  it("comes 15 s after the last turn", () => {
    expect(SELECTION_MS).toBe(15_000);
    const s = selectedAt(2, abc);
    expect(shown(s, T0 + 14_999, abc)).toBe("c 3/3");
    expect(shown(s, T0 + 15_000, abc)).toBe("a 1/3");
  });

  it("a turn at either end starts the 15 s again", () => {
    const end = selectedAt(2, abc);
    end.turn(T0 + 14_000, 1, abc);
    expect(shown(end, T0 + 28_999, abc)).toBe("c 3/3");
    expect(shown(end, T0 + 29_000, abc)).toBe("a 1/3");

    const top = new SessionSelection();
    top.turn(T0, -1, abc);
    expect(shown(top, T0 + 14_999, list("b", "a", "c"))).toBe("a 2/3");
    expect(shown(top, T0 + 15_000, list("b", "a", "c"))).toBe("b 1/3");
  });

  it("a clock set back ends it for good", () => {
    const s = selectedAt(2, abc);
    expect(shown(s, T0 - 1, abc)).toBe("a 1/3");
    expect(shown(s, T0 + 1, abc)).toBe("a 1/3");
  });
});

describe("SessionSelection.hold", () => {
  const abc = list("a", "b", "c");

  it("selects the session it names for 15 s, also the most urgent one", () => {
    const s = new SessionSelection();
    s.hold(T0, "a", abc);
    expect(shown(s, T0 + 14_999, list("b", "a", "c"))).toBe("a 2/3");
    expect(shown(s, T0 + 15_000, list("b", "a", "c"))).toBe("b 1/3");
  });

  it("renews the time of the selected session and replaces another selection", () => {
    const s = selectedAt(1, abc);
    s.hold(T0 + 10_000, "b", abc);
    expect(shown(s, T0 + 24_999, abc)).toBe("b 2/3");
    s.hold(T0 + 24_999, "c", abc);
    expect(shown(s, T0 + 25_000, abc)).toBe("c 3/3");
  });

  it("a session that is not in the list changes nothing", () => {
    const s = selectedAt(1, abc);
    s.hold(T0 + 10_000, "gone", abc);
    expect(shown(s, T0 + 14_999, abc)).toBe("b 2/3");
    expect(shown(s, T0 + 15_000, abc)).toBe("a 1/3");
  });
});
