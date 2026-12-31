import type { HostSnapshot } from "@vibetribe/core";
import type { HookEnvelope } from "@vibetribe/protocol";
import { afterEach, expect, it } from "vitest";
import { type RunningVibeTribe, startVibeTribe } from "../src/compose";
import { MemorySurface } from "../src/memory-surface";
import { svgFromDataUrl } from "./helpers";

let app: RunningVibeTribe | null = null;
afterEach(async () => {
  await app?.stop();
  app = null;
});

const until = async (check: () => boolean, ms = 2_000): Promise<void> => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("condition not met in time");
    await new Promise((r) => setTimeout(r, 10));
  }
};

const file = (name: string, pid: number): HostSnapshot["sessions"][number] => ({
  sessionId: name,
  pid,
  cwd: `C:/${name}`,
  entrypoint: "claude-desktop",
  name,
  hostSessionId: `local_${name}`,
  bridgeSessionId: null,
  status: "idle",
  waitingFor: null,
});

const stop = (id: string, pid: number): HookEnvelope => ({
  v: 1,
  kind: "hook",
  source: { host: "win", os: "windows", distro: null, entrypoint: "claude-desktop" },
  session: { id, cwd: `C:/${id}`, pid, hostSessionId: null },
  event: {
    name: "Stop",
    ts: 0,
    toolName: null,
    toolUseId: null,
    agentId: null,
    notificationType: null,
    errorType: null,
    reason: null,
    auto: null,
    backgroundTasks: null,
  },
});

it("a turned sessions dial opens the session it showed when pushed, marks it seen and writes no settings", async () => {
  const surface = new MemorySurface();
  const urls: string[] = [];
  const running = await startVibeTribe({
    surface,
    hub: {
      port: 0,
      token: "t",
      usage: null,
      sources: [
        {
          name: "sessions:win",
          host: "win",
          hostKind: "windows",
          scan: async (at) => ({
            host: "win",
            hostKind: "windows",
            at,
            sessions: [file("first", 7), file("second", 8)],
          }),
        },
      ],
    },
    opener: {
      open: async (url) => {
        urls.push(url);
        return "opened";
      },
    },
    log: () => {},
    tickMs: 10,
    maxFramesPerSecond: 100,
  });
  app = running;
  const { hub } = running.hub;
  await until(() => hub.state(Date.now()).sessions.length === 2);
  hub.ingest(stop("first", 7), Date.now() - 1_000);
  hub.ingest(stop("second", 8), Date.now());
  running.keyAppeared({
    id: "dial",
    role: "sessionsDial",
    device: "plus",
    row: 0,
    column: 0,
    controller: "Encoder",
  });
  const strip = () => svgFromDataUrl(surface.strips.get("dial") ?? "") ?? "";
  await until(() => strip().includes(">first<") && strip().includes(">1/2<"));
  running.turn("dial", 1);
  await until(() => strip().includes(">second<") && strip().includes(">2/2<"));
  running.pushed("dial");
  running.turn("dial", -1);
  // several ticks: without the push the strip would be back on the first session
  await new Promise((r) => setTimeout(r, 100));
  running.press("dial", "short");
  await until(() => strip().includes(">Open…<"));
  const seen = () =>
    Object.fromEntries(hub.state(Date.now()).sessions.map((v) => [v.title, v.episodeSeen]));
  await until(() => seen().second === true);
  expect(seen()).toEqual({ first: false, second: true });
  expect(urls).toEqual(["claude://claude.ai/epitaxy/local_second"]);
  expect(surface.settings.size).toBe(0);
});
