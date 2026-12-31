import type { SessionView } from "@vibetribe/core";
import { describe, expect, it } from "vitest";
import { FLASH_MS } from "../src/deck/feedback";
import { contentSignature, framePriority } from "../src/deck/frame";
import type { KeyPlacement } from "../src/deck/keys";
import type { DeckCommand } from "../src/deck/press";
import { stripFor } from "../src/deck/strips";
import { jumpUrlFor } from "../src/jump/target";
import { deckHarness, hubState, session, T0, view, waiting } from "./helpers";

const dial = (column: number, role: KeyPlacement["role"] = "sessionsDial"): KeyPlacement => ({
  id: `plus:dial:${column}`,
  role,
  device: "plus",
  row: 0,
  column,
  controller: "Encoder",
});
const A = "plus:dial:0";
const B = "plus:dial:1";

const slotKey = (n: number): KeyPlacement => ({
  id: `plus:slot:${n}`,
  role: "slot",
  device: "plus",
  row: 1,
  column: n,
});

/** Seen questions a, b, c, … in this order: calm, with clocks that show minutes. */
const asks = (...ids: string[]): SessionView[] =>
  ids.map((id, i) =>
    session(id, {
      state: "needs_input",
      episodeSince: T0 - 600_000 + i,
      hostSessionId: `local_${id}`,
    }),
  );

const textOf = (svg: string, id: string) =>
  new RegExp(`<text id="${id}"[^>]*>([^<]*)<`).exec(svg)?.[1];
/** "title place" of a sessions strip. */
const shown = (svg: string) => `${textOf(svg, "vt-title")} ${textOf(svg, "vt-position")}`;

/** A deck that shows `sessions` on one sessions dial, its first image accepted at T0. */
const start = (
  sessions: SessionView[],
  o: Parameters<typeof deckHarness>[0] = {},
): ReturnType<typeof deckHarness> & { update: (now: number, sessions: SessionView[]) => void } => {
  const h = deckHarness({ max: 100, keys: [dial(0)], ...o });
  h.d.update(hubState({ sessions }), [], T0);
  h.d.tick(T0);
  return {
    ...h,
    update: (now, next) => {
      h.d.update(hubState({ sessions: next }), [], now);
      h.d.tick(now);
    },
  };
};

const types = (cmds: DeckCommand[]) => cmds.map((c) => c.type);
const pressed = (cmds: DeckCommand[]) =>
  cmds.map((c) => `${c.type} ${"session" in c ? c.session.title : ""}`);

describe("what a sessions dial shows", () => {
  it("the most urgent session with its place, as a strip, and follows the top of the list", () => {
    const { sends, svgOf, update } = start([session("calm"), ...asks("a", "b")]);
    expect(sends).toHaveLength(1);
    expect(sends[0]).toMatchObject({ id: A, kind: "strip" });
    expect(svgOf(A)).toContain('width="200" height="100"');
    expect(shown(svgOf(A))).toBe("a 1/3");
    update(T0 + 1_000, [session("calm"), ...asks("a", "b"), waiting("urgent", T0)]);
    expect(shown(svgOf(A))).toBe("urgent 1/4");
  });

  it("No sessions without any, where turning and pressing do nothing", () => {
    const { d, svgOf, sentTo, update } = start([]);
    expect(svgOf(A)).toContain(">No sessions<");
    expect(d.turn(A, 1, T0 + 10)).toEqual([]);
    expect(d.press(A, "short", T0 + 20)).toEqual([]);
    expect(d.press(A, "long", T0 + 30)).toEqual([]);
    d.tick(T0 + 250);
    expect(sentTo(A)).toBe(1);
    update(T0 + 500, asks("a", "b"));
    expect(shown(svgOf(A))).toBe("a 1/2");
    update(T0 + 1_000, []);
    expect(svgOf(A)).toContain(">No sessions<");
  });

  it("before the first hub state a turn does nothing", () => {
    const { d, sends } = deckHarness({ keys: [dial(0)] });
    expect(d.turn(A, 1, T0)).toEqual([]);
    d.tick(T0);
    expect(sends).toEqual([]);
  });
});

describe("turning a sessions dial", () => {
  it("steps one session per event, stops at both ends and saves nothing", () => {
    const { d, svgOf } = start(asks("a", "b", "c"));
    const turn = (ticks: number, at: number) => {
      expect(d.turn(A, ticks, at)).toEqual([]);
      d.tick(at);
      return shown(svgOf(A));
    };
    expect([1, 4, 1, 1].map((t, i) => turn(t, T0 + 250 * (i + 1)))).toEqual([
      "b 2/3",
      "c 3/3",
      "c 3/3",
      "c 3/3",
    ]);
    expect([-1, -3, -1].map((t, i) => turn(t, T0 + 250 * (i + 5)))).toEqual([
      "b 2/3",
      "a 1/3",
      "a 1/3",
    ]);
  });

  it("fast turns count from the selected session, not from the last image, and cost one image", () => {
    const { d, svgOf, sentTo } = start(asks("a", "b", "c", "d", "e"));
    for (const ms of [10, 20, 30, 40, 50]) d.turn(A, ms === 50 ? -1 : 1, T0 + ms);
    expect(shown(svgOf(A))).toBe("a 1/5");
    d.tick(T0 + 250);
    expect(shown(svgOf(A))).toBe("d 4/5");
    expect(sentTo(A)).toBe(2);
  });

  it("the selection follows its session through the list, and gives way when that session leaves", () => {
    const { d, svgOf, update } = start(asks("a", "b", "c", "d"));
    d.turn(A, 1, T0);
    update(T0 + 1_000, asks("c", "a", "d", "b"));
    expect(shown(svgOf(A))).toBe("b 4/4");
    update(T0 + 2_000, asks("c", "b", "a", "d"));
    update(T0 + 3_000, asks("c", "a", "d"));
    expect(shown(svgOf(A))).toBe("a 2/3");
    update(T0 + 4_000, asks("c", "a"));
    expect(shown(svgOf(A))).toBe("a 2/2");
    update(T0 + 5_000, asks("c"));
    expect(shown(svgOf(A))).toBe("c 1/1");
  });

  it("keeps up with the list while the app refuses its images", () => {
    const { d, svgOf, update, rejectKey } = start(asks("a", "b", "c", "d"));
    d.turn(A, 1, T0);
    d.tick(T0);
    rejectKey(A);
    d.turn(A, 1, T0 + 100);
    d.tick(T0 + 100);
    update(T0 + 200, asks("c", "a", "b", "d"));
    update(T0 + 300, asks("a", "b", "d"));
    rejectKey("");
    d.tick(T0 + 2_000);
    expect(shown(svgOf(A))).toBe("a 1/3");
  });

  it("15 s after the last turn the most urgent session is back; a turn at the end counts", () => {
    const { d, svgOf } = start(asks("a", "b"));
    d.turn(A, 1, T0);
    d.turn(A, 1, T0 + 10_000);
    d.tick(T0 + 24_750);
    expect(shown(svgOf(A))).toBe("b 2/2");
    d.tick(T0 + 25_000);
    expect(shown(svgOf(A))).toBe("a 1/2");
  });

  it("a clock set back ends the selection", () => {
    const { d, svgOf } = start(asks("a", "b"));
    d.turn(A, 1, T0 + 5_000);
    d.tick(T0 + 5_000);
    expect(shown(svgOf(A))).toBe("b 2/2");
    d.tick(T0 + 4_000);
    d.tick(T0 + 6_000);
    expect(shown(svgOf(A))).toBe("a 1/2");
  });

  it("two dials select on their own; one that comes back starts at the top", () => {
    const { d, svgOf, sentTo } = start(asks("a", "b", "c"), { keys: [dial(0), dial(1)] });
    d.turn(A, 1, T0);
    d.turn(A, 1, T0);
    d.turn(B, 1, T0);
    d.tick(T0 + 250);
    expect([A, B].map((id) => shown(svgOf(id)))).toEqual(["c 3/3", "b 2/3"]);
    expect([sentTo(A), sentTo(B)]).toEqual([2, 2]);
    d.keyDisappeared(A, T0 + 300);
    expect(d.turn(A, 1, T0 + 350)).toEqual([]);
    d.keyAppeared(dial(0), T0 + 400);
    d.tick(T0 + 500);
    expect([A, B].map((id) => shown(svgOf(id)))).toEqual(["a 1/3", "b 2/3"]);
    expect([sentTo(A), sentTo(B)]).toEqual([3, 2]);
  });
});

describe("pressing a sessions dial", () => {
  it("short opens the shown session and marks it seen, long only marks it seen", () => {
    const [a, b] = asks("a", "b");
    const { d, svgOf } = start(asks("a", "b"));
    expect(d.press(A, "short", T0)).toEqual([
      { type: "jump", session: a, url: "claude://claude.ai/epitaxy/local_a", markSeen: true },
    ]);
    d.turn(A, 1, T0 + 100);
    d.tick(T0 + 250);
    expect(d.press(A, "long", T0 + 300)).toEqual([{ type: "seen", session: b }]);
    d.tick(T0 + 500);
    expect(svgOf(A)).not.toContain("vt-jump");
  });

  it("a session without a link counts as seen and says No link", () => {
    const { d, svgOf } = start([session("cli", { state: "needs_input", episodeSince: T0 })]);
    expect(pressed(d.press(A, "short", T0))).toEqual(["no_target cli", "seen cli"]);
    d.tick(T0 + 250);
    expect(textOf(svgOf(A), "vt-jump")).toBe("No link");
    d.tick(T0 + FLASH_MS.no_target);
    expect(svgOf(A)).not.toContain("vt-jump");
  });

  it("an opencode session in WSL opens in the web client", () => {
    const oc = view({
      agent: "opencode",
      key: { host: "opencode:wsl:Ubuntu", sessionId: "ses_d9e7Abc" },
      entrypoint: null,
    });
    const { d } = start([oc], { jumpUrl: (v) => jumpUrlFor(v, "http://localhost:4096") });
    expect(d.press(A, "short", T0)).toMatchObject([
      { type: "jump", url: expect.stringMatching(/^http:\/\/localhost:4096\//), markSeen: true },
    ]);
  });

  it("acts on the session of the last accepted image, which then stays, not on a newer selection", () => {
    const { d, svgOf } = start(asks("a", "b", "c"));
    d.turn(A, 1, T0 + 10);
    expect(pressed(d.press(A, "short", T0 + 20))).toEqual(["jump a"]);
    d.tick(T0 + 250);
    expect(shown(svgOf(A))).toBe("a 1/3");
    expect(textOf(svgOf(A), "vt-jump")).toBe("Open…");
  });

  it("acts on the session of the last accepted image, not on a new most urgent one", () => {
    const { d, svgOf } = start(asks("a", "b"));
    d.update(hubState({ sessions: [waiting("new", T0), ...asks("a", "b")] }), [], T0 + 10);
    expect(pressed(d.press(A, "long", T0 + 20))).toEqual(["seen a"]);
    d.tick(T0 + 250);
    expect(shown(svgOf(A))).toBe("a 2/3");
  });

  it("does nothing once the session it shows is gone", () => {
    const { d } = start(asks("a", "b"));
    d.update(hubState({ sessions: asks("b") }), [], T0 + 10);
    expect(types(d.press(A, "short", T0 + 20))).toEqual([]);
    expect(types(d.press(A, "long", T0 + 20))).toEqual([]);
  });

  it("does nothing while it still says No sessions, even if the last session is back", () => {
    const { d, update } = start(asks("a"));
    update(T0 + 250, []);
    d.update(hubState({ sessions: asks("a") }), [], T0 + 300);
    expect(d.press(A, "long", T0 + 310)).toEqual([]);
  });

  it.each(["short", "long"] as const)("a %s press keeps the session for another 15 s", (kind) => {
    const { d, svgOf, update } = start(asks("a", "b"));
    d.press(A, kind, T0 + 1_000);
    update(T0 + 15_750, asks("b", "a"));
    expect(shown(svgOf(A))).toBe("a 2/2");
    d.tick(T0 + 16_000);
    expect(shown(svgOf(A))).toBe("b 1/2");
  });

  it("Open… stays while the dial shows the pressed session and does not come back with it", () => {
    const { d, svgOf } = start(asks("a", "b"));
    d.press(A, "short", T0);
    d.tick(T0 + 250);
    expect(textOf(svgOf(A), "vt-jump")).toBe("Open…");
    d.turn(A, 1, T0 + 300);
    d.tick(T0 + 500);
    expect(svgOf(A)).not.toContain("vt-jump");
    d.turn(A, -1, T0 + 600);
    d.tick(T0 + 750);
    expect(shown(svgOf(A))).toBe("a 1/2");
    expect(svgOf(A)).not.toContain("vt-jump");
  });

  it("the flash stays on the pressed dial: another dial with the same session shows its clock", () => {
    const { d, svgOf } = start(asks("a"), { keys: [dial(0), dial(1)] });
    d.press(A, "short", T0);
    d.tick(T0 + 250);
    expect(textOf(svgOf(A), "vt-jump")).toBe("Open…");
    expect(textOf(svgOf(B), "vt-clock")).toBe("10");
  });
});

describe("pushing a sessions dial acts on the session shown when it went down", () => {
  it("also when the selection ends before the release", () => {
    const { d, svgOf } = start(asks("a", "b"));
    d.turn(A, 1, T0);
    d.tick(T0 + 250);
    d.pushed(A, T0 + 14_600);
    d.tick(T0 + 15_250);
    expect(shown(svgOf(A))).toBe("b 2/2");
    expect(pressed(d.press(A, "long", T0 + 15_300))).toEqual(["seen b"]);
  });

  it("also when a more urgent session arrives while it is held", () => {
    const { d, svgOf, update } = start(asks("a", "b"));
    d.pushed(A, T0 + 100);
    update(T0 + 250, [waiting("new", T0), ...asks("a", "b")]);
    expect(shown(svgOf(A))).toBe("a 2/3");
    expect(pressed(d.press(A, "long", T0 + 800))).toEqual(["seen a"]);
  });

  it("also when it slips a step while held; after the release it turns again", () => {
    const { d, svgOf } = start(asks("a", "b"));
    d.pushed(A, T0 + 100);
    expect(d.turn(A, 1, T0 + 200)).toEqual([]);
    d.tick(T0 + 250);
    expect(shown(svgOf(A))).toBe("a 1/2");
    expect(pressed(d.press(A, "short", T0 + 300))).toEqual(["jump a"]);
    d.turn(A, 1, T0 + 400);
    d.tick(T0 + 500);
    expect(shown(svgOf(A))).toBe("b 2/2");
  });

  it("not on the one that moved up when that session is gone, nor on one that came later", () => {
    const { d, svgOf, update } = start(asks("a", "b"));
    d.pushed(A, T0 + 100);
    update(T0 + 250, asks("b"));
    expect(shown(svgOf(A))).toBe("b 1/1");
    expect(d.press(A, "long", T0 + 800)).toEqual([]);
    update(T0 + 1_000, []);
    d.pushed(A, T0 + 1_100);
    update(T0 + 1_250, asks("c"));
    expect(d.press(A, "long", T0 + 1_800)).toEqual([]);
    expect(pressed(d.press(A, "long", T0 + 2_000))).toEqual(["seen c"]);
  });

  it("a push before the first hub state or one the dial left with does not block turning", () => {
    const h = deckHarness({ max: 100, keys: [dial(0)] });
    const title = () => shown(h.svgOf(A));
    h.d.pushed(A, T0);
    h.d.press(A, "short", T0 + 100);
    h.d.update(hubState({ sessions: asks("a", "b") }), [], T0 + 200);
    h.d.turn(A, 1, T0 + 200);
    h.d.tick(T0 + 250);
    expect(title()).toBe("b 2/2");
    h.d.pushed(A, T0 + 300);
    h.d.keyDisappeared(A, T0 + 400);
    h.d.keyAppeared(dial(0), T0 + 500);
    h.d.turn(A, 1, T0 + 600);
    h.d.tick(T0 + 750);
    expect(title()).toBe("b 2/2");
  });
});

describe("frames of a sessions dial", () => {
  const strip = {
    kind: "sessions",
    shown: {
      session: { kind: "slot", title: "a", state: "working", badge: "WSL", run: 5, wait: null },
      index: 1,
      total: 2,
    },
  } as const;

  it("wait and running time are clocks; session, place and flash are state", () => {
    const sig = contentSignature(strip);
    const over = (session: object, place: object = {}) =>
      contentSignature({
        ...strip,
        shown: { ...strip.shown, ...place, session: { ...strip.shown.session, ...session } },
      });
    expect(over({ run: 6 })).toBe(sig);
    expect(over({ wait: 6 })).toBe(sig);
    expect(over({}, { index: 2 })).not.toBe(sig);
    expect(over({}, { total: 3 })).not.toBe(sig);
    expect(over({ title: "b" })).not.toBe(sig);
    expect(over({ bgCount: 1 })).not.toBe(sig);
    expect(over({ flash: "jumping" })).not.toBe(sig);
    expect(contentSignature({ kind: "sessions", shown: null })).not.toBe(sig);
    expect(framePriority(strip, false, false)).toBe(framePriority({ kind: "empty" }, false, false));
  });

  it("a session that breathes on its key stands still on the strip: only its clock moves", () => {
    const { d, sends, svgOf } = start([waiting("a", T0)], { keys: [dial(0), slotKey(0)] });
    for (let ms = 250; ms <= 10_000; ms += 250) d.tick(T0 + ms);
    const strips = sends.filter((s) => s.id === A);
    expect(strips).toHaveLength(11);
    expect(sends.length - strips.length).toBeGreaterThan(30);
    expect(textOf(svgOf(A), "vt-clock")).toBe("10");
    for (const s of strips) expect(decodeURIComponent(s.image)).toContain('stroke-opacity="1"');
  });

  it("the dots of a working session stand still, a new tool is no new image", () => {
    const { d, sentTo, update } = start([session("w", { state: "working", detail: "Bash" })]);
    for (let ms = 250; ms <= 10_000; ms += 250) d.tick(T0 + ms);
    update(T0 + 10_250, [session("w", { state: "working", detail: "Read" })]);
    expect(sentTo(A)).toBe(1);
  });

  it("its own clock follows the step of the budget guard", () => {
    const clock = (clockStepS: 1 | 2) =>
      stripFor(dial(0), hubState(), {
        now: T0 + 7_000,
        animated: new Set(),
        slotIds: [],
        inbox: { summary: { top: null, waitingCount: 0, overflowCount: 0 }, cycle: null },
        currentOf: () => ({ session: waiting("a", T0), index: 1, total: 1 }),
        clockStepS,
      });
    expect(clock(1)).toMatchObject({ shown: { session: { wait: 7 } } });
    expect(clock(2)).toMatchObject({ shown: { session: { wait: 6 } } });
  });

  it("its clock counts in the budget while the dial is there: the clocks of the keys take 2 s steps", () => {
    const keys = [dial(0), ...[0, 1, 2].map(slotKey)];
    const sessions = [
      waiting("a", T0),
      waiting("b", T0),
      session("c", { state: "done_unseen", episodeSince: T0 }),
    ];
    const { d, svgOf } = start(sessions, { max: 10, keys });
    /** the seconds the calm key shows from `from` to `to` */
    const seconds = (from: number, to: number): number[] => {
      const seen = new Set<number>();
      for (let ms = from; ms <= to; ms += 250) {
        d.tick(T0 + ms);
        seen.add(Number(textOf(svgOf("plus:slot:2"), "vt-clock")));
      }
      return [...seen];
    };
    expect(textOf(svgOf(A), "vt-title")).toBe("a");
    expect(seconds(4_000, 12_000).filter((n) => n % 2 === 1)).toEqual([]);
    d.keyDisappeared(A, T0 + 12_100);
    expect(seconds(14_000, 20_000).filter((n) => n % 2 === 1)).toEqual([15, 17, 19]);
  });

  it("next to two breathing keys, four fresh turns and the inbox the budget holds and the strip's clock moves", () => {
    const keys: KeyPlacement[] = [
      dial(0),
      { id: "plus:inbox", role: "inbox", device: "plus", row: 0, column: 1 },
      ...[0, 1, 2, 3, 4, 5].map(slotKey),
    ];
    const working = ["w1", "w2", "w3", "w4"].map((id) =>
      session(id, { state: "working", workingSince: T0 }),
    );
    const { d, svgOf } = start([waiting("a", T0), waiting("b", T0), ...working], { max: 10, keys });
    let behind = 0;
    for (let t = T0; t <= T0 + 29_000; t += 250) {
      d.tick(t);
      expect(d.mirror(t).sentLastSecond).toBeLessThanOrEqual(10);
      const clock = Number(textOf(svgOf(A), "vt-clock") ?? Number.NaN);
      if (t > T0 + 1_000) behind = Math.max(behind, (t - T0) / 1_000 - clock);
    }
    // two breathing keys leave one clock image per second for six clocks: measured 5.75 s
    expect(behind).toBeLessThan(6);
  });
});
