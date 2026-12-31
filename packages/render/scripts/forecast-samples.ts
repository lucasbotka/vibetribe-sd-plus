import {
  type AuthState,
  type ForecastView,
  forecastOf,
  levelOf,
  UsageTrail,
  WINDOW_MS,
  type WindowView,
} from "@vibetribe/core";
import { forecastStrip } from "../src/sessions/forecast";
import { limitTile } from "../src/sessions/fromCore";
import type { ForecastStrip } from "../src/sessions/model";

/**
 * Forecast strips as the deck builds them: readings go through core's `UsageTrail` and
 * `forecastOf`, so curve, speed, end and statement belong together. One per statement and note,
 * plus the widest texts and the ends of a window.
 */

/** Saturday 14:00 in Berlin */
const NOW = Date.UTC(2026, 9, 10, 12, 0);
const TZ = "Europe/Berlin";
const H = 3_600_000;

interface Options {
  auth?: AuthState;
  noWindow?: boolean;
  loginLeftMs?: number;
  /** age of the last reading; older than 15 minutes is stale */
  agoMs?: number;
}

const strip = (
  label: "5h" | "Week",
  w: WindowView | null,
  f: ForecastView | null,
  o: Options = {},
): ForecastStrip =>
  forecastStrip(
    limitTile(label, w, o.auth ?? "ok", NOW, TZ, o.noWindow ?? false, o.loginLeftMs ?? null),
    w,
    f,
    TZ,
  );

/** A window with `readings` (hours since it began, percent); the last entry is the last reading. */
function forecast(
  label: "5h" | "Week",
  readings: [number, number][],
  o: Options = {},
): ForecastStrip {
  const id = label === "5h" ? "five_hour" : "seven_day";
  const [ageH, usedPct] = readings.at(-1) ?? [0, 0];
  const receivedAt = NOW - (o.agoMs ?? 0);
  const start = receivedAt - ageH * H;
  const resetsAt = start + WINDOW_MS[id];
  const w: WindowView = {
    id,
    usedPct,
    resetsAt,
    pacePct: null,
    aheadOfPlan: false,
    level: levelOf(usedPct),
    stale: (o.agoMs ?? 0) > 15 * 60_000,
    receivedAt,
    rolledOver: false,
  };
  const trail = new UsageTrail();
  for (const [h, pct] of readings) trail.note(id, { usedPct: pct, resetsAt }, start + h * H);
  const f = forecastOf(id, { usedPct, resetsAt, receivedAt }, trail.points(id, resetsAt));
  return strip(label, w, f, o);
}

/** The window has ended and no reading of the next one has come yet. */
const ROLLED_OVER: WindowView = {
  id: "five_hour",
  usedPct: 0,
  resetsAt: null,
  pacePct: null,
  aheadOfPlan: false,
  level: "neutral",
  stale: false,
  receivedAt: NOW,
  rolledOver: true,
};

const OUT_5H: [number, number][] = [
  [0.3, 6],
  [0.7, 18],
  [1.1, 32],
  [1.35, 46],
  [1.6, 52],
  [1.85, 58],
];

const OUT_WEEK: [number, number][] = [
  [10, 6],
  [30, 21],
  [48, 38],
  [60, 47],
  [72, 56],
  [84, 66],
];

export const FORECAST_SAMPLES: [string, ForecastStrip][] = [
  ["forecast-5h-out", forecast("5h", OUT_5H)],
  [
    "forecast-5h-lasts",
    forecast("5h", [
      [0.4, 5],
      [0.9, 14],
      [1.35, 27],
      [1.85, 31],
    ]),
  ],
  [
    "forecast-5h-used-up",
    forecast("5h", [
      [0.5, 14],
      [1.2, 41],
      [2, 66],
      [2.6, 90],
      [3, 100],
    ]),
  ],
  // a window younger than 15 minutes has no speed yet
  [
    "forecast-5h-young",
    forecast("5h", [
      [0.05, 1],
      [0.16, 4],
    ]),
  ],
  // the dot at the very start of a window and just before its reset
  ["forecast-5h-start", forecast("5h", [[0, 0]])],
  [
    "forecast-5h-end",
    forecast("5h", [
      [1, 20],
      [3, 60],
      [4.99, 90],
    ]),
  ],
  // readings stopped for hours: the rise found afterwards is spread over the pause
  [
    "forecast-5h-after-pause",
    forecast("5h", [
      [0.5, 6],
      [1, 10],
      [1.2, 10],
      [4, 50],
    ]),
  ],
  [
    "forecast-5h-red",
    forecast("5h", [
      [0.5, 10],
      [1.5, 35],
      [2.5, 60],
      [3.5, 82],
      [3.75, 88],
      [4, 91],
    ]),
  ],
  // the curve and the line ahead pass through the top left corner: the speed moves
  [
    "forecast-5h-early-burst",
    forecast("5h", [
      [0.1, 20],
      [0.25, 45],
      [0.5, 68],
      [0.75, 74],
    ]),
  ],
  [
    "forecast-5h-early-burst-flat",
    forecast("5h", [
      [0.1, 30],
      [0.3, 62],
      [2.5, 62],
    ]),
  ],
  ["forecast-week-out", forecast("Week", OUT_WEEK)],
  // the widest statement of a week, "Wed 23:59"
  [
    "forecast-week-out-widest",
    forecast(
      "Week",
      [
        [8, 6],
        [20, 20],
        [36, 35],
        [48, 41],
        [60, 47],
      ],
      { agoMs: 60_000 },
    ),
  ],
  [
    "forecast-week-lasts",
    forecast("Week", [
      [12, 5],
      [36, 16],
      [60, 27],
      [72, 33],
      [96, 41],
    ]),
  ],
  // the widest speed texts: "99 %/day" (a week has no speed in its first day) and "<1 %/day"
  [
    "forecast-week-fast",
    forecast("Week", [
      [30, 0],
      [40, 38],
      [54, 99],
    ]),
  ],
  [
    "forecast-week-slow",
    forecast("Week", [
      [110, 1],
      [120, 1],
    ]),
  ],
  ["forecast-sign-in", forecast("5h", OUT_5H, { auth: "expired" })],
  ["forecast-sign-in-no-data", strip("5h", null, null, { auth: "expired" })],
  // the widest login note, "Login 59m", where the speed would be; the forecast stays
  ["forecast-login", forecast("Week", OUT_WEEK, { loginLeftMs: 59 * 60_000 })],
  ["forecast-login-no-data", strip("5h", null, null, { loginLeftMs: 59 * 60_000 })],
  ["forecast-as-of", forecast("5h", OUT_5H, { agoMs: 30 * 60_000 })],
  ["forecast-no-window", strip("5h", null, null, { noWindow: true })],
  ["forecast-no-data", strip("Week", null, null)],
  ["forecast-new-window", strip("5h", ROLLED_OVER, null)],
];
