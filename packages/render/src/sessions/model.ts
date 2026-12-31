import type { Agent, Badge, LimitLevel, SessionState } from "@vibetribe/core";
import type { BackTile } from "../back";
import type { EmptyTile } from "../empty";
import type { FrameHealth } from "../theme";

/**
 * Tile models of the Claude Design handoff (design-system/components/index.d.ts). Optional fields
 * may be left out, as in the reference samples; `fromCore` always fills them.
 */

/** Brief feedback on a pressed key (spec §9): a jump is under way, or there is nothing to jump to. */
export type KeyFlash = "jumping" | "no_target";

/**
 * Origin values of the handoff (`APP`, `WIN`, `WSL`, `REM`, `?`) plus `MAC`. Core produces only
 * WIN, WSL, MAC and REM; `APP` and `?` remain because the reference samples are fixed data.
 */
export type OriginBadge = Badge | "APP" | "?";

export interface SlotTile {
  kind: "slot";
  /** Desktop session name or folder; wrapped to 2 lines, emoji stripped, empty shows "–". */
  title: string;
  state: SessionState;
  badge: OriginBadge;
  /** opencode's badge stands in a box; absent = claude. */
  agent?: Agent;
  /** Seconds waited ("42 s", "3 min", "1:05 h", "12 h"); shown for the four waiting states. */
  wait?: number | null;
  /** working only: seconds the turn has run, in the clock's place; null or absent = not known. */
  run?: number | null;
  /** Tool, "Subagent", "Kompaktiert", error kind or job split; shown whole or not at all. */
  detail?: string | null;
  bgCount?: number | null;
  /** Job count unchanged for 30 min: badge and word show "?". */
  bgStale?: boolean;
  /**
   * thick = unseen and needs me / error / Done, thin = seen, normal = none. Absent: thick for
   * done_unseen (handoff v2), none otherwise.
   */
  frame?: "thick" | "thin" | "normal";
  /** Accent opacity for frame and tint: 0.35, 0.675, 1 (breathing steps). */
  level?: number;
  /** working only: which of the three dots is lit (0–2). */
  tick?: number;
  /** Press feedback in the footer ("Open…" / "No link"); absent = none. */
  flash?: KeyFlash;
  /** idle only: Claude compacted the conversation in the background; the word reads "Compact". */
  compacted?: boolean;
}

export interface InboxTop {
  title: string;
  state: SessionState;
  /** seconds the top session has waited (comfortable shows it) */
  wait?: number | null;
}

export interface InboxTile {
  kind: "inbox";
  waiting: number;
  top: InboxTop | null;
  /** Running sessions without a visible slot, shown as "+N". */
  overflow?: number;
  /** While cycling (5 s window): 1-based position in the waiting list. */
  cycle?: { index: number; total: number } | null;
  /** Press feedback ("Open…" / "No link"); absent = none. */
  flash?: KeyFlash;
}

export interface LimitTile {
  kind: "limit";
  label: "5h" | "Week";
  usedPct: number | null;
  pacePct?: number | null;
  /** "42m", "2h 15m", "3d 4h" */
  resetIn?: string | null;
  level?: LimitLevel;
  ahead?: boolean;
  stale?: boolean;
  /** Replaces the reset line: "As of 14:32", "Sign in", "No data", "No window", "New window". */
  note?: string | null;
}

export interface ExtraTile {
  kind: "extra";
  /** Preformatted amount with currency sign, e.g. "€12.40"; null = no data. */
  used: string | null;
  limit: string | null;
  ratio: number | null;
  level?: LimitLevel;
  stale?: boolean;
  /** "As of 14:32", "Sign in", "No data", or why extra usage is inactive: "Disabled", "No credit",
   * "Limit hit", "Inactive" (the amount then shows "off"). */
  note?: string | null;
}

/** `off`: no source of this kind is configured (not an error); `missing`: a configured source is down. */
export type SourceHealth = FrameHealth;

export interface StatusRow {
  /** "WIN", "WSL" (Windows) or "MAC" (Mac), "REM" and "LIM" */
  source: string;
  health: SourceHealth;
}

export interface StatusTile {
  kind: "status";
  rows: StatusRow[];
  /** comfortable: all sources (5 s after a tap) */
  expanded?: boolean;
  /** At most 11 characters, e.g. "Port in use", "No token"; adds a thick error frame. */
  alert?: string | null;
}

/** The live key for the main screen: the logo's six dots, filled by the sessions. */
export interface HomeTile {
  kind: "home";
  /** The most urgent waiting session on the larger top dot; null: nobody waits. */
  top: {
    state: SessionState;
    /** Opacity while it breathes; absent or 1: solid. */
    level?: number;
  } | null;
  /** Further sessions by priority, clockwise from the top dot; only five fit. */
  others: SessionState[];
  /** Number in the centre of the circle; 0 shows none. */
  waiting: number;
  /** Worst source health: stale adds a thin frame, missing a thick one. */
  health?: "ok" | "stale" | "missing";
}

/**
 * The key that opens the Claude platform dashboard (API credit balance): fixed words, no data.
 * No API tells the remaining credit, so the key only leads there.
 */
export interface CreditsTile {
  kind: "credits";
}

/** Every tile of the session family, as `renderSession` draws it. */
export type SessionTile =
  | SlotTile
  | EmptyTile
  | InboxTile
  | LimitTile
  | ExtraTile
  | StatusTile
  | HomeTile
  | BackTile
  | CreditsTile;

/** The limits dial's touch strip: both windows, the 5-hour window on top. */
export interface LimitsStrip {
  kind: "limits";
  fiveHour: LimitTile;
  week: LimitTile;
}

/** A place in the forecast graph. */
export interface GraphPoint {
  /** fraction of the window: 0 = its start, 1 = its reset */
  t: number;
  /** used percent, 0 to 100 */
  pct: number;
}

/**
 * One window's forecast: where the speed at the last reading leads, over a graph of the window.
 * Nothing in it counts with the clock: between readings it changes only when the limit tile's
 * note or dimming does, or the window ends. Places along the window come in steps of 0.005.
 */
export interface ForecastStrip {
  kind: "forecast";
  label: "5h" | "Week";
  /**
   * The note of the limit tile for the same window. It takes the statement's place; only the
   * login warning ("Login 2d") takes the speed's instead and leaves the forecast as it is.
   */
  note: string | null;
  stale: boolean;
  level: LimitLevel;
  /**
   * "Out 16:05", for the week "Thu 14:00", "Lasts" or "Used up"; null without a speed yet, on
   * stale data and with a note other than the login warning.
   */
  statement: string | null;
  /** "24 %/h", "19 %/day", "<1 %/h"; null without a speed yet. */
  speed: string | null;
  /**
   * The use so far, from the window's start to the last reading, flat where a percentage was
   * read again; empty without a reset time.
   */
  curve: GraphPoint[];
  /** Where the line ahead of the last reading ends, a whole percent; null where `statement` is, and at 100 %. */
  end: GraphPoint | null;
  /** From this fraction of the window on the limit is used up; null while it lasts and where `statement` is null. */
  outFrom: number | null;
}

/** One session as a slot key has it, without what a strip never shows: details and motion. */
export type StripSession = Omit<SlotTile, "detail" | "level" | "tick">;

/** The sessions dial's touch strip: one session and its place in the list of all. */
export interface SessionsStrip {
  kind: "sessions";
  /** null: there are no sessions */
  shown: {
    session: StripSession;
    /** 1-based */
    index: number;
    total: number;
  } | null;
}

/**
 * What one 200 x 100 touch strip segment above a dial shows: a session, the limits pair, one
 * window's forecast, or the model of the extra or status key.
 */
export type StripTile = SessionsStrip | LimitsStrip | ForecastStrip | ExtraTile | StatusTile;
