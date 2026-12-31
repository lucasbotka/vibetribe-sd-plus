import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type BackgroundSummary,
  forecastOf,
  levelOf,
  type SessionView,
  UsageTrail,
  WINDOW_MS,
  type WindowId,
} from "@vibetribe/core";
import type { HubState } from "@vibetribe/hub";
import { HAS_DEJAVU, svgToPng } from "@vibetribe/render/png";
import { decodePng, encodePng, type Raster } from "@vibetribe/render/raster";
import { Deck } from "../src/deck/deck";
import type { KeyPlacement, KeyRole } from "../src/deck/keys";
import { PLUS_PROFILE } from "../src/ids";
import { PROFILES } from "../src/layouts";

/**
 * Draws `docs/readme/dials.gif` (`pnpm readme:dials`; needs ffmpeg and DejaVu Sans): the Stream
 * Deck + with invented sessions while dials 1 and 2 are turned. The images come from the real
 * `Deck`, fed with the dial events below on a clock of its own.
 */

const GIF = fileURLToPath(new URL("../../../docs/readme/dials.gif", import.meta.url));
/** A multiple of 6 s, the period of the working dots, so the loop has no seam there. */
const LOOP_MS = 24_000;
const FRAME_MS = 50;
const TICK_MS = 250;
const MIN = 60_000;
const HOUR = 60 * MIN;
const T0 = Date.UTC(2026, 9, 10, 12, 0);

/** Pixels per unit; a key tile is 144 units, a strip segment 200 x 100. */
const SCALE = 1.5;
const WIDTH = 840;
const HEIGHT = 706;
const DECK_X = 20;
const DECK_Y = 20;
const PITCH = 200;
const STRIP_Y = DECK_Y + 364;
const KNOB_Y = DECK_Y + 524;
const INK = "#F3F5F8";
const LINE = "#3A424E";
const GROUND = "#0E1116";
const ACCENT = "#FFB524";

const TURN_MS = 200;
const TURN_DEG = 30;
const TURNS: readonly { at: number; dial: number }[] = [
  ...[1_250, 2_250, 3_250, 4_250, 5_000, 5_750].map((at) => ({ at, dial: 0 })),
  ...[11_250, 15_000, 18_750].map((at) => ({ at, dial: 1 })),
];
const PUSH = { from: 7_250, to: 7_500 };

interface Scene {
  from: number;
  text: string;
  step: number;
  hint?: { dial: number; kind: "turn" | "push" };
}
const SCENES: readonly Scene[] = [
  {
    from: 0,
    text: "Turn dial 1: all your sessions, the most urgent first.",
    step: 0,
    hint: { dial: 0, kind: "turn" },
  },
  {
    from: 6_350,
    text: "Push it: the session opens, even one without a key.",
    step: 1,
    hint: { dial: 0, kind: "push" },
  },
  {
    from: 10_250,
    text: "Turn dial 2: when does the 5-hour limit run out?",
    step: 2,
    hint: { dial: 1, kind: "turn" },
  },
  {
    from: 14_600,
    text: "One more turn: the weekly limit.",
    step: 2,
    hint: { dial: 1, kind: "turn" },
  },
  {
    from: 19_250,
    text: "After 15 seconds, dial 1 is back at the most urgent session.",
    step: 3,
  },
];
const STEPS = 4;

const jobs = (count: number): BackgroundSummary => ({
  count,
  kinds: { shell: count, agent: 0, monitor: 0, other: 0 },
  stale: false,
});

function session(
  n: number,
  title: string,
  badge: "WSL" | "WIN" | "REM",
  over: Partial<SessionView> = {},
): SessionView {
  const key = { host: "demo", sessionId: String(n) };
  return {
    id: `${key.host}/${key.sessionId}`,
    key,
    hostKind: badge === "REM" ? "remote" : badge === "WIN" ? "windows" : "wsl",
    agent: "claude",
    badge,
    title,
    cwd: "/demo",
    state: "idle",
    detail: null,
    errorType: null,
    episodeSince: null,
    episodeSeen: true,
    background: jobs(0),
    pid: null,
    entrypoint: "claude-desktop",
    hostSessionId: `local_${n}`,
    bridgeSessionId: null,
    ...over,
  };
}

/** Whole minutes plus a few seconds, so no clock changes within the loop. */
const ago = (minutes: number): number => T0 - minutes * MIN - 5_000;

const SESSIONS: SessionView[] = [
  session(1, "Checkout API", "WSL", {
    state: "needs_permission",
    // between two reminder pulses (core `animatedIds`): the key stands still through the loop
    episodeSince: T0 - 184_000,
    episodeSeen: false,
  }),
  session(2, "Release notes", "WSL", {
    state: "done_unseen",
    episodeSince: ago(7),
    episodeSeen: false,
  }),
  session(3, "Refactor auth", "WSL", {
    state: "working",
    workingSince: ago(26),
    background: jobs(2),
  }),
  session(4, "Search index", "WSL", { state: "working", workingSince: ago(12) }),
  session(5, "Unit tests", "WIN", { state: "working", workingSince: ago(4) }),
  session(6, "Nightly build", "WIN", { state: "background", background: jobs(3) }),
  session(7, "Docs site", "WSL"),
  session(8, "Landing page", "REM"),
];

/** A window with `readings` (hours since it began, percent); the last one is read at T0. */
function limit(id: WindowId, readings: [number, number][], pacePct: number) {
  const [ageH, usedPct] = readings.at(-1) ?? [0, 0];
  const start = T0 - ageH * HOUR;
  const resetsAt = start + WINDOW_MS[id];
  const trail = new UsageTrail();
  for (const [h, pct] of readings) trail.note(id, { usedPct: pct, resetsAt }, start + h * HOUR);
  const reading = { usedPct, resetsAt, receivedAt: T0 };
  return {
    view: {
      id,
      ...reading,
      pacePct,
      aheadOfPlan: usedPct > pacePct,
      level: levelOf(usedPct),
      stale: false,
      rolledOver: false,
    },
    forecast: forecastOf(id, reading, trail.points(id, resetsAt)),
  };
}

function hubState(): HubState {
  const five = limit(
    "five_hour",
    [
      [0, 0],
      [0.4, 8],
      [0.9, 21],
      [1.3, 30],
      [1.7, 44],
      [2.1, 57],
      [2.45, 68],
      [2.75, 82],
    ],
    55,
  );
  const week = limit(
    "seven_day",
    [
      [0, 0],
      [14, 9],
      [24, 11],
      [38, 24],
      [48, 27],
      [62, 38],
      [72, 41],
      [86, 50],
      [92, 52],
    ],
    55,
  );
  const ok = { health: "ok", lastAt: T0, error: null } as const;
  return {
    now: T0,
    sessions: SESSIONS,
    pins: [],
    recent: [],
    invalidEnvelopes: 0,
    sources: { "sessions:win": ok, "sessions:wsl:demo": ok, "sessions:remote": ok, usage: ok },
    limits: {
      fiveHour: five.view,
      sevenDay: week.view,
      noWindow: [],
      auth: "ok",
      loginExpiresAt: null,
      extra: {
        enabled: true,
        usedCredits: 12.4,
        monthlyLimit: 50,
        currency: "EUR",
        stale: false,
        receivedAt: T0,
      },
      forecast: { fiveHour: five.forecast, sevenDay: week.forecast },
    },
  };
}

const place = (role: KeyRole, row: number, column: number): KeyPlacement => ({
  id: `${role}:${row}:${column}`,
  role,
  device: "demo",
  row,
  column,
});
const PROFILE = PROFILES.find((p) => p.entry === PLUS_PROFILE);
const KEYS: readonly KeyPlacement[] = (PROFILE?.layout ?? []).flatMap((roles, row) =>
  roles.map((role, column) =>
    role === "back"
      ? { ...place("home", row, column), deviceType: 7, back: true }
      : place(role, row, column),
  ),
);
const DIALS: readonly KeyPlacement[] = (PROFILE?.dials ?? []).flatMap((role, column) =>
  role ? [{ ...place(role, 0, column), controller: "Encoder" as const }] : [],
);
const dialId = (dial: number): string => DIALS[dial]?.id ?? "";

function knobAngle(dial: number, t: number): number {
  let degrees = 0;
  for (const turn of TURNS) {
    if (turn.dial !== dial) continue;
    const done = Math.min(1, Math.max(0, (t - turn.at) / TURN_MS));
    degrees += TURN_DEG * (1 - (1 - done) ** 2);
  }
  return Math.round(degrees * 10) / 10;
}

function turnArrow(x: number): string {
  const at = (degrees: number, radius: number): string => {
    const a = (degrees * Math.PI) / 180;
    return `${(x + radius * Math.sin(a)).toFixed(1)} ${(KNOB_Y - radius * Math.cos(a)).toFixed(1)}`;
  };
  return (
    `<path d="M${at(20, 51)}A51 51 0 0 1 ${at(88, 51)}" fill="none" stroke="${ACCENT}" stroke-width="4" stroke-linecap="round"/>` +
    `<path d="M${at(88, 44)}L${at(88, 58)}L${at(103, 51)}Z" fill="${ACCENT}"/>`
  );
}

function knob(dial: number, t: number, hint: Scene["hint"]): string {
  const x = DECK_X + PITCH / 2 + PITCH * dial;
  const on = hint?.dial === dial;
  const down = dial === 0 && t >= PUSH.from && t < PUSH.to;
  const r = down ? 37 : 41;
  const ring = down ? 'r="46"' : 'r="51" stroke-dasharray="5 7"';
  return (
    `<circle cx="${x}" cy="${KNOB_Y}" r="${r}" fill="${down ? LINE : GROUND}" stroke="${on ? INK : LINE}" stroke-width="3"/>` +
    `<rect x="${x - 2}" y="${KNOB_Y - r + 6}" width="4" height="15" rx="2" fill="${on ? INK : "#7A8494"}" transform="rotate(${knobAngle(dial, t)} ${x} ${KNOB_Y})"/>` +
    (on && hint.kind === "turn" ? turnArrow(x) : "") +
    (on && hint.kind === "push"
      ? `<circle cx="${x}" cy="${KNOB_Y}" ${ring} fill="none" stroke="${ACCENT}" stroke-width="4"/>`
      : "")
  );
}

function backdrop(t: number): string {
  const scene = SCENES.findLast((s) => s.from <= t);
  const steps = Array.from(
    { length: STEPS },
    (_, i) =>
      `<rect x="${WIDTH / 2 - 78 + i * 40}" y="678" width="32" height="4" rx="2" fill="${i === scene?.step ? INK : LINE}"/>`,
  );
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">` +
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="#08090D"/>` +
    `<rect x="${DECK_X}" y="${DECK_Y}" width="800" height="584" rx="28" fill="#191E25" stroke="#2A313B" stroke-width="2"/>` +
    `<rect x="${DECK_X + 1}" y="${STRIP_Y}" width="798" height="100" fill="${GROUND}"/>` +
    DIALS.map((_, dial) => knob(dial, t, scene?.hint)).join("") +
    `<text x="${WIDTH / 2}" y="650" text-anchor="middle" font-family="DejaVu Sans" font-weight="700" font-size="21" fill="${INK}">${scene?.text}</text>` +
    `${steps.join("")}</svg>`
  );
}

const rasters = new Map<string, Raster>();
function raster(svg: string, units: number): Raster {
  const known = rasters.get(svg);
  if (known) return known;
  const drawn = decodePng(svgToPng(svg, units * SCALE));
  rasters.set(svg, drawn);
  return drawn;
}

/** Puts an opaque tile on the picture; what lies outside its rounded corners stays. */
function put(picture: Raster, tile: Raster, x0: number, y0: number, radius: number): void {
  const beyond = (v: number, size: number): number =>
    Math.max(radius - v - 0.5, v + 0.5 - (size - radius), 0);
  for (let y = 0; y < tile.height; y++)
    for (let x = 0; x < tile.width; x++) {
      const corner = Math.hypot(beyond(x, tile.width), beyond(y, tile.height));
      const cover = radius === 0 ? 1 : Math.min(1, Math.max(0, radius - corner + 0.5));
      const to = ((y0 + y) * picture.width + x0 + x) * 4;
      const from = (y * tile.width + x) * 4;
      for (let c = 0; c < 3; c++)
        picture.data[to + c] = Math.round(
          (tile.data[from + c] ?? 0) * cover + (picture.data[to + c] ?? 0) * (1 - cover),
        );
    }
}

interface Frame {
  png: Buffer;
  ms: number;
}

function drawFrames(): Frame[] {
  const images = new Map<string, string>();
  const deck = new Deck({
    send: (id, image) => {
      images.set(id, decodeURIComponent(image.slice(image.indexOf(",") + 1)));
      return true;
    },
    timeZone: "Europe/Berlin",
    jumpUrl: (v) => `claude://claude.ai/epitaxy/${v.hostSessionId}`,
  });
  // one loop ahead of the first frame, so every image is there and the dots are in step
  for (const key of [...KEYS, ...DIALS]) deck.keyAppeared(key, T0 - LOOP_MS);
  deck.update(hubState(), [], T0 - LOOP_MS);
  for (let t = -LOOP_MS; t < 0; t += TICK_MS) deck.tick(T0 + t);

  const events = [
    ...TURNS.map(({ at, dial }) => ({ at, run: () => deck.turn(dialId(dial), 1, T0 + at) })),
    { at: PUSH.from, run: () => deck.pushed(dialId(0), T0 + PUSH.from) },
    { at: PUSH.to, run: () => deck.press(dialId(0), "short", T0 + PUSH.to) },
  ];
  const frames: Frame[] = [];
  let shown = "";
  for (let t = 0; t < LOOP_MS; t += FRAME_MS) {
    for (const event of events) if (event.at === t) event.run();
    if (t % TICK_MS === 0) deck.tick(T0 + t);
    const back = backdrop(t);
    const state = [back, ...images.values()].join();
    const last = frames.at(-1);
    if (last && state === shown) {
      last.ms += FRAME_MS;
      continue;
    }
    shown = state;
    const ground = raster(back, WIDTH);
    const picture: Raster = { ...ground, data: Buffer.from(ground.data) };
    for (const key of KEYS) {
      const x = DECK_X + 28 + PITCH * key.column;
      const y = DECK_Y + 24 + 168 * key.row;
      put(picture, raster(images.get(key.id) ?? "", 144), x * SCALE, y * SCALE, 14 * SCALE);
    }
    for (const dial of DIALS) {
      const x = DECK_X + PITCH * dial.column;
      put(picture, raster(images.get(dial.id) ?? "", PITCH), x * SCALE, STRIP_Y * SCALE, 0);
    }
    frames.push({ png: encodePng(picture), ms: FRAME_MS });
  }
  return frames;
}

// without the font the picture would be redrawn with other letters or none
if (!HAS_DEJAVU) throw new Error("DejaVu Sans is not installed");
const dir = mkdtempSync(join(tmpdir(), "vibetribe-dials-"));
try {
  const frames = drawFrames();
  const list = ["ffconcat version 1.0"];
  frames.forEach(({ png, ms }, i) => {
    writeFileSync(join(dir, `${i}.png`), png);
    list.push(`file ${i}.png`, `duration ${ms / 1_000}`);
  });
  // ffmpeg ignores the duration of the last entry unless a file follows it
  list.push(`file ${frames.length - 1}.png`);
  writeFileSync(join(dir, "frames.txt"), list.join("\n"));
  const palette =
    "split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle";
  execFileSync("ffmpeg", [
    ...["-v", "error", "-y", "-f", "concat", "-i", join(dir, "frames.txt")],
    ...["-vf", palette, "-fps_mode", "passthrough", "-loop", "0", GIF],
  ]);
  process.stdout.write(`${GIF}: ${frames.length} frames\n`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
