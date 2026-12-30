import { describe, expect, it } from "vitest";
import { SessionStore } from "../src/store";
import type { SessionFileInfo } from "../src/types";
import { ev, file, KEY } from "./helpers";

const T = 1_000_000;

function setup(host = KEY.host, hostKind: "wsl" | "remote" = "wsl") {
  const store = new SessionStore();
  const scan = (at: number, over: Partial<SessionFileInfo>) =>
    store.applyFileDelta(host, hostKind, at, file(over));
  const view = (at = T) => store.view(at)[0];
  return { store, scan, view, since: (at = T) => view(at)?.workingSince };
}

const permission = (at: number) =>
  ev({ type: "wait_start", at, reason: "permission", waitId: "w1", toolName: "Bash" });

describe("start of the running turn", () => {
  it("hooks: counts from the prompt, through tools, and ends with Stop", () => {
    const { store, since, view } = setup();
    store.apply(ev({ type: "prompt_submit", at: T, auto: false }));
    store.apply(
      ev({ type: "tool_start", at: T + 5_000, toolName: "Bash", toolUseId: null, agentId: null }),
    );
    expect(since()).toBe(T);
    store.apply(ev({ type: "stop", at: T + 9_000, background: null }));
    expect(view()?.state).toBe("done_unseen");
    expect(view()).not.toHaveProperty("workingSince");
    store.apply(ev({ type: "prompt_submit", at: T + 20_000, auto: true }));
    expect(since()).toBe(T + 20_000);
  });

  it("an open request hides the time but does not restart it", () => {
    const { store, since, view } = setup();
    store.apply(ev({ type: "prompt_submit", at: T, auto: false }));
    store.apply(permission(T + 60_000));
    expect(view()?.state).toBe("needs_permission");
    expect(since()).toBeUndefined();
    store.apply(ev({ type: "wait_end", at: T + 90_000, waitId: "w1" }));
    expect(view()?.state).toBe("working");
    expect(since()).toBe(T);
  });

  it("session files only (no hooks): counts from the scan that saw the turn start", () => {
    const { scan, since, view } = setup();
    scan(T, { status: "idle" });
    expect(since()).toBeUndefined();
    scan(T + 2_000, { status: "busy", promptedAt: T - 500_000 });
    scan(T + 60_000, { status: "busy", statusAt: T + 59_000 });
    expect(since()).toBe(T + 2_000);
    scan(T + 70_000, { status: "waiting", waitingFor: "permission prompt" });
    scan(T + 80_000, { status: "busy" });
    expect(since()).toBe(T + 2_000);
    scan(T + 90_000, { status: "idle" });
    expect(view()?.state).toBe("idle");
    scan(T + 100_000, { status: "busy" });
    expect(since()).toBe(T + 100_000);
  });

  it("a request that is the first sign of a turn starts it", () => {
    const { scan, since } = setup();
    scan(T, { status: "idle" });
    scan(T + 2_000, { status: "waiting", waitingFor: "permission prompt" });
    scan(T + 9_000, { status: "busy" });
    expect(since()).toBe(T + 2_000);
  });

  it("first seen in the middle of a turn: counts from the last prompt, never from the future", () => {
    const busy = setup();
    busy.scan(T, { status: "busy", promptedAt: T - 300_000 });
    expect(busy.since()).toBe(T - 300_000);
    const waiting = setup();
    waiting.scan(T, { status: "waiting", promptedAt: T - 300_000 });
    waiting.scan(T + 1_000, { status: "busy" });
    expect(waiting.since()).toBe(T - 300_000);
    const unknown = setup();
    unknown.scan(T, { status: "busy" });
    expect(unknown.since()).toBe(T);
    const ahead = setup();
    ahead.scan(T, { status: "busy", promptedAt: T + 5_000 });
    expect(ahead.since()).toBe(T);
  });

  it("a remote session's prompt time is another computer's clock: not used", () => {
    const { scan, since } = setup("remote:x", "remote");
    scan(T, { status: "busy", promptedAt: T - 300_000 });
    expect(since()).toBe(T);
  });
});
