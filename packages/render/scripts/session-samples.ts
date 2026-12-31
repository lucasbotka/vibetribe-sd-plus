import type { SessionView } from "@vibetribe/core";
import { sessionsStrip } from "../src/sessions/fromCore";
import type { KeyFlash, SessionsStrip } from "../src/sessions/model";
import { sessionView } from "./samples";

/**
 * Touch strips of the sessions dial as the deck builds them from core views: every state, seen and
 * unseen, plus the widest realistic texts (clock, job count, origin box, position, titles).
 */

const NOW = Date.UTC(2026, 9, 10, 12, 0);
const MIN = 60_000;
/** The widest clocks: "59 min" and "9:59 h" take the same room. */
const WIDEST = 59 * MIN;

const jobs = (count: number, stale = false): Pick<SessionView, "background"> => ({
  background: { count, kinds: { shell: count, agent: 0, monitor: 0, other: 0 }, stale },
});

const strip = (
  over: Partial<SessionView>,
  o: { place?: [number, number]; flash?: KeyFlash } = {},
): SessionsStrip => {
  const [index, total] = o.place ?? [3, 7];
  const session = { ...sessionView, title: "Fix login", episodeSince: null, ...over };
  return sessionsStrip({ session, index, total }, { now: NOW, flash: o.flash ?? null });
};

const waiting = (
  state: SessionView["state"],
  ms: number,
  over: Partial<SessionView> = {},
): Partial<SessionView> => ({ state, episodeSince: NOW - ms, episodeSeen: false, ...over });

const working = (ms: number, over: Partial<SessionView> = {}): Partial<SessionView> => ({
  state: "working",
  workingSince: NOW - ms,
  ...over,
});

export const SESSION_SAMPLES: [string, SessionsStrip][] = [
  ["session-approve", strip(waiting("needs_permission", 3 * MIN), { place: [1, 7] })],
  ["session-approve-seen", strip(waiting("needs_permission", 3 * MIN, { episodeSeen: true }))],
  ["session-input", strip(waiting("needs_input", 42_000, { badge: "WIN" }))],
  ["session-error", strip(waiting("error", 65 * MIN, { errorType: "server_error" }))],
  ["session-done", strip(waiting("done_unseen", 7 * MIN))],
  ["session-done-seen", strip(waiting("done_unseen", 7 * MIN, { episodeSeen: true }))],
  ["session-limited", strip({ state: "throttled", errorType: "rate_limit" })],
  ["session-working", strip(working(4 * MIN, { detail: "Bash" }))],
  ["session-working-jobs", strip(working(12 * MIN, jobs(3)))],
  ["session-working-jobs-only", strip({ state: "working", ...jobs(3) })],
  ["session-working-stale-jobs", strip(working(WIDEST, jobs(3, true)))],
  // the widest lower rows: with the origin in its box, and a count of three signs
  ["session-working-one-job", strip(working(WIDEST, { ...jobs(1), badge: "MAC" }))],
  [
    "session-working-one-job-opencode",
    strip(working(WIDEST, { ...jobs(1), badge: "MAC", agent: "opencode" })),
  ],
  ["session-working-99-jobs", strip(working(WIDEST, { ...jobs(120), badge: "MAC" }))],
  [
    "session-working-99-jobs-opencode",
    strip(working(9 * 60 * MIN + WIDEST, { ...jobs(120), badge: "MAC", agent: "opencode" })),
  ],
  ["session-background", strip({ state: "background", ...jobs(3) })],
  ["session-background-many", strip({ state: "background", ...jobs(120) }, { place: [28, 28] })],
  ["session-background-stale", strip({ state: "background", ...jobs(3, true) })],
  ["session-idle", strip({ state: "idle", badge: "REM" })],
  ["session-compact", strip({ state: "idle", compacted: true })],
  ["session-offline", strip({ state: "no_signal" }, { place: [7, 7] })],
  ["session-offline-opencode", strip({ state: "no_signal", agent: "opencode" })],
  ["session-opencode", strip(waiting("needs_input", WIDEST, { agent: "opencode", badge: "MAC" }))],
  // the widest upper row: the longest waiting word against a two-digit position
  [
    "session-long-title",
    strip(
      waiting("needs_permission", 3 * MIN, {
        title: "Mobile Entwicklung Northwind: Anmeldung und Rechnungen",
      }),
      { place: [28, 28] },
    ),
  ],
  ["session-japanese-title", strip({ state: "idle", title: "ログイン修正" })],
  ["session-open", strip(working(12 * MIN, jobs(3)), { flash: "jumping" })],
  ["session-no-link", strip(waiting("needs_input", 42_000), { flash: "no_target" })],
  ["session-none", sessionsStrip(null, { now: NOW })],
];
