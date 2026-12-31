import type { SessionView } from "@vibetribe/core";
import { describe, expect, it } from "vitest";
import { sessionView } from "../scripts/samples";
import { textWidth } from "../src/metrics";
import { sessionsStrip, slotTile } from "../src/sessions/fromCore";
import type { SessionsStrip, StripSession } from "../src/sessions/model";
import { renderStrip } from "../src/sessions/strip";
import { C } from "../src/theme";
import { noBreath } from "./fakeBreath";
import { sample, tagOf, textOf } from "./strip-helpers";

const NOW = 10_000_000_000;

const model = (over: Partial<StripSession> = {}, index = 3, total = 7): SessionsStrip => ({
  kind: "sessions",
  shown: {
    session: { kind: "slot", title: "atlas", state: "working", badge: "WSL", ...over },
    index,
    total,
  },
});
const svg = (over?: Partial<StripSession>) => renderStrip(model(over));
const drawn = (name: string) => renderStrip(sample(name));
const num = (el: string | undefined, name: string): number =>
  Number(new RegExp(` ${name}="([^"]+)"`).exec(el ?? "")?.[1]);

describe("the model of a sessions strip", () => {
  const view: SessionView = {
    ...sessionView,
    state: "working",
    detail: "Bash",
    workingSince: NOW - 25_900,
    background: { count: 3, kinds: { shell: 3, agent: 0, monitor: 0, other: 0 }, stale: false },
  };
  const strip = (v: SessionView, o = {}) =>
    sessionsStrip({ session: v, index: 2, total: 5 }, { now: NOW, ...o });

  it("is the slot tile of the session without detail and motion, plus its place", () => {
    const { detail, level, tick, ...rest } = slotTile(view, {
      now: NOW,
      animated: false,
      breath: noBreath,
    });
    expect([detail, level, tick]).toEqual(["Bash", 1, 0]);
    expect(strip(view)).toEqual({
      kind: "sessions",
      shown: { session: rest, index: 2, total: 5 },
    });
    expect(strip(view).shown?.session).toMatchObject({ run: 25, bgCount: 3 });
  });

  it("carries the flash and moves its clock in the steps it is given", () => {
    expect(strip(view, { clockStepS: 2 }).shown?.session.run).toBe(24);
    expect(strip(view, { flash: "jumping" }).shown?.session.flash).toBe("jumping");
    expect(strip(view).shown?.session).not.toHaveProperty("flash");
  });

  it("is empty without a session", () => {
    expect(sessionsStrip(null, { now: NOW })).toEqual({ kind: "sessions", shown: null });
  });
});

describe("the upper row of a sessions strip", () => {
  it.each([
    ["session-approve", "diamond", "Approve", C.permission],
    ["session-input", "bubble", "Input", C.input],
    ["session-error", "octagon", "Error", C.error],
    ["session-done", "check", "Done", C.done],
    ["session-limited", "hourglass", "Limited", C.throttled],
    ["session-working", "dots", "Working", C.working],
    ["session-background", "pie", "3 jobs", C.working],
    ["session-background-stale", "pie", "? jobs", C.working],
    ["session-idle", "dash", "Idle", C.idle],
    ["session-compact", "dash", "Compact", C.idle],
    ["session-offline", "unplugged", "Offline", C.offline],
  ])("%s: the %s symbol and the word %s, 16 px bold in the state colour", (name, mark, word, c) => {
    const s = drawn(name);
    expect(tagOf(s, "vt-glyph")).toContain(`data-glyph="${mark}"`);
    expect(textOf(s, "vt-state-word")).toBe(word);
    expect(tagOf(s, "vt-state-word")).toContain(`font-size="16" font-weight="700" fill="${c}"`);
  });

  it("the place in the list stands on the right, 12 px", () => {
    const s = drawn("session-approve");
    expect(textOf(s, "vt-position")).toBe("1/7");
    expect(tagOf(s, "vt-position")).toMatch(
      new RegExp(
        `x="186" [^>]*font-size="12" font-weight="400" fill="${C.muted}" text-anchor="end"`,
      ),
    );
  });

  it("the symbol is filled while the session is unseen, as on a key", () => {
    const mark = (name: string) => /<g id="vt-glyph".*?<\/g>/.exec(drawn(name))?.[0];
    expect(mark("session-approve")).toContain(`<g fill="${C.permission}">`);
    expect(mark("session-approve-seen")).toContain(`stroke="${C.permission}"`);
    expect(mark("session-done-seen")).toContain(`<g fill="${C.done}">`);
  });
});

describe("the frame of a sessions strip", () => {
  it("is thick with a tint inside it while unseen", () => {
    const s = drawn("session-approve");
    expect(tagOf(s, "vt-frame")).toContain(
      `x="5" y="5" width="190" height="90" rx="15" fill="none" stroke="${C.permission}" stroke-width="6" stroke-opacity="1"`,
    );
    expect(tagOf(s, "vt-tint")).toContain(
      `x="6" y="6" width="188" height="88" rx="12" fill="${C.permission}" fill-opacity="0.12"`,
    );
    expect(tagOf(drawn("session-done"), "vt-frame")).toContain(`stroke="${C.done}"`);
  });

  it("is thin without a tint once seen, dashed when offline, and absent on a calm session", () => {
    const seen = drawn("session-approve-seen");
    expect(tagOf(seen, "vt-frame")).toContain(`stroke="${C.permission}" stroke-width="3"/>`);
    expect(seen).not.toContain("vt-tint");
    const offline = drawn("session-offline");
    expect(tagOf(offline, "vt-frame")).toContain(
      `stroke="${C.faint}" stroke-width="2" stroke-dash`,
    );
    expect(offline).not.toContain("vt-tint");
    for (const name of ["session-working", "session-idle", "session-done-seen", "session-none"])
      expect(drawn(name), name).not.toContain("vt-frame");
  });
});

describe("the title of a sessions strip", () => {
  it("is one line of 18 px, elided with … at 172 px", () => {
    const s = drawn("session-long-title");
    const title = textOf(s, "vt-title") ?? "";
    expect(title).toBe("Mobile Entwicklu…");
    expect(textWidth(title, 18, 400)).toBeLessThanOrEqual(172);
    expect(tagOf(s, "vt-title")).toContain(`font-size="18" font-weight="400" fill="${C.ink}"`);
    expect(textOf(drawn("session-idle"), "vt-title")).toBe("Fix login");
    expect(tagOf(drawn("session-offline"), "vt-title")).toContain(`fill="${C.muted}"`);
  });

  it("loses emoji; a title the font cannot draw gives way to the folder; text is escaped", () => {
    expect(textOf(svg({ title: "🚀 ship   it" }), "vt-title")).toBe("ship it");
    expect(textOf(svg({ title: "" }), "vt-title")).toBe("–");
    expect(textOf(drawn("session-japanese-title"), "vt-title")).toBe("acme");
    expect(textOf(svg({ title: 'a<b & "c"' }), "vt-title")).toBe("a&lt;b &amp; &quot;c&quot;");
  });
});

describe("the lower row of a sessions strip", () => {
  const clock = (s: string) =>
    [textOf(s, "vt-clock"), textOf(s, "vt-clock-unit")].filter((t) => t !== undefined).join(" ");
  const right = (s: string, id: string, size: number): number =>
    num(tagOf(s, id), "x") + textWidth(textOf(s, id) ?? "", size, 400);

  it("shows how long the session waits or works, the number 16 px bold and the unit 14 px", () => {
    expect(clock(drawn("session-input"))).toBe("42 s");
    expect(clock(drawn("session-error"))).toBe("1:05 h");
    expect(clock(drawn("session-working"))).toBe("4 min");
    for (const name of ["session-limited", "session-background", "session-idle", "session-offline"])
      expect(clock(drawn(name)), name).toBe("");
    const s = drawn("session-input");
    expect(tagOf(s, "vt-clock")).toContain(`font-size="16" font-weight="700" fill="${C.ink}"`);
    expect(tagOf(s, "vt-clock-unit")).toContain(
      `font-size="14" font-weight="400" fill="${C.muted}"`,
    );
  });

  it("a working session with jobs shows them behind its clock, 14 px", () => {
    const s = drawn("session-working-jobs");
    expect(clock(s)).toBe("12 min");
    expect(textOf(s, "vt-bg-count")).toBe("3 jobs");
    expect(tagOf(s, "vt-bg-count")).toContain(`font-size="14" font-weight="400" fill="${C.muted}"`);
    expect(tagOf(s, "vt-bg-glyph")).toContain('data-glyph="pie"');
    expect(right(s, "vt-clock-unit", 14)).toBeLessThan(num(tagOf(s, "vt-bg-count"), "x") - 16);
    expect(textOf(drawn("session-working-stale-jobs"), "vt-bg-count")).toBe("? jobs");
  });

  it("without a known start the jobs stand at the left edge", () => {
    const s = drawn("session-working-jobs-only");
    expect(clock(s)).toBe("");
    expect(tagOf(s, "vt-bg-glyph")).toContain('transform="translate(14 ');
  });

  it("only a working session shows its jobs there", () => {
    for (const state of ["needs_input", "done_unseen", "background", "no_signal"] as const)
      expect(svg({ state, wait: 60, bgCount: 2 }), state).not.toContain("vt-bg-count");
    expect(svg({ bgCount: 0 })).not.toContain("vt-bg-count");
  });

  it("short of room, first the word jobs goes, then the count; the clock always stays", () => {
    const count = (run: number, bgCount: number) => {
      const s = svg({ run, bgCount, badge: "MAC", agent: "opencode" });
      expect(clock(s)).not.toBe("");
      if (s.includes("vt-bg-count"))
        expect(num(tagOf(s, "vt-chip"), "x") - right(s, "vt-bg-count", 14)).toBeGreaterThan(8);
      expect(s.includes("vt-bg-glyph")).toBe(s.includes("vt-bg-count"));
      return textOf(s, "vt-bg-count");
    };
    expect(count(59 * 60, 1)).toBe("1 jobs");
    expect(count(5, 100)).toBe("99+ jobs");
    expect(count(59 * 60, 100)).toBe("99+");
    expect(count(9_999_999 * 3_600, 100)).toBeUndefined();
  });

  it("press feedback takes the place of clock and jobs until it is gone; the origin stays", () => {
    const open = drawn("session-open");
    expect(textOf(open, "vt-jump")).toBe("Open…");
    expect(tagOf(open, "vt-jump")).toContain('x="14" y="84"');
    expect(textOf(open, "vt-badge")).toBe("WSL");
    expect(open).not.toMatch(/vt-clock|vt-bg-/);
    const noLink = drawn("session-no-link");
    expect(textOf(noLink, "vt-jump")).toBe("No link");
    expect(noLink).not.toContain("vt-clock");
  });

  it("the origin is 14 px bold on the right, for opencode dark on a box around it", () => {
    const claude = drawn("session-working");
    expect(tagOf(claude, "vt-badge")).toMatch(
      new RegExp(`x="186" y="84" [^>]*font-size="14" font-weight="700" fill="${C.muted}"`),
    );
    expect(claude).not.toContain("vt-chip");
    const opencode = drawn("session-opencode");
    const chip = tagOf(opencode, "vt-chip");
    expect(chip).toContain(`fill="${C.muted}"`);
    expect(tagOf(opencode, "vt-badge")).toContain(`fill="${C.ground}"`);
    expect(num(chip, "x") + num(chip, "width")).toBe(189);
    expect(num(chip, "width")).toBeCloseTo(textWidth("MAC", 14, 700) + 6, 1);
    expect(num(chip, "y")).toBeLessThanOrEqual(84 - 12);
    expect(num(chip, "y") + num(chip, "height")).toBeLessThanOrEqual(90);
    expect(tagOf(drawn("session-offline-opencode"), "vt-chip")).toContain(`fill="${C.faint}"`);
  });
});

it("a sessions strip without sessions says so, muted and in the middle", () => {
  const s = drawn("session-none");
  expect(textOf(s, "vt-empty")).toBe("No sessions");
  expect(tagOf(s, "vt-empty")).toMatch(
    new RegExp(`x="100" [^>]*fill="${C.muted}" text-anchor="middle"`),
  );
  expect(s.match(/<text/g)).toHaveLength(1);
});

it("the working dots of a sessions strip stand still", () => {
  expect(drawn("session-working")).toContain('id="vt-work-tick" data-tick="0"');
});
