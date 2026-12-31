import { clampNum, clockParts } from "../clock";
import { glyph } from "../glyphs";
import { cleanTitle, fit, textWidth } from "../metrics";
import { C } from "../theme";
import { FLASH_TEXT } from "./labels";
import type { SessionsStrip, StripSession } from "./model";
import { clockOf, defaultFrame, jobsWord, origin, originWidth } from "./parts";
import { SS, STRIP, stripDoc, stripFrame, stripTint, text } from "./strip-kit";
import { STATES, stateWord } from "./theme";

/**
 * One session in a touch strip segment, read like its slot key: state and place in the list, title,
 * then clock, background jobs and origin. Nothing moves but the clock.
 */

/** Texts keep 6 px to the inner edge of the thick frame. */
const ROW = { left: 14, right: 186, state: 27, title: 56, foot: 84 } as const;

/** The number of jobs behind the clock, without its word or not at all when it does not fit. */
function jobs(m: StripSession, x: number): string {
  if (m.state !== "working" || !(m.bgStale || (m.bgCount ?? 0) > 0)) return "";
  const count = m.bgStale ? "?" : clampNum(m.bgCount ?? 0);
  const textX = x + 16;
  const room = ROW.right - originWidth(m, SS.detail) - 8 - textX;
  const s = [`${count} jobs`, count].find((t) => textWidth(t, SS.detail, 400) <= room);
  if (!s) return "";
  return (
    glyph("pie", C.muted, { id: "vt-bg-glyph", x, y: ROW.foot - 12, size: 13 }) +
    text("vt-bg-count", textX, ROW.foot, s, SS.detail, 400, C.muted)
  );
}

function clockAndJobs(m: StripSession): string {
  const clock = clockOf(m);
  if (clock === null) return jobs(m, ROW.left);
  const [num, unit] = clockParts(clock);
  const unitX = ROW.left + textWidth(num, SS.word, 700) + 4;
  return (
    text("vt-clock", ROW.left, ROW.foot, num, SS.word, 700, C.ink) +
    text("vt-clock-unit", unitX, ROW.foot, unit, SS.detail, 400, C.muted) +
    jobs(m, unitX + textWidth(unit, SS.detail, 400) + 12)
  );
}

export function stripSessions({ shown }: SessionsStrip): string {
  if (!shown)
    return stripDoc(
      text("vt-empty", STRIP.width / 2, ROW.title, "No sessions", SS.word, 400, C.muted, "middle"),
    );
  const m = shown.session;
  const st = STATES[m.state];
  const color = C[st.color];
  const frame = m.frame ?? defaultFrame(m);
  const filled = frame === "thick" || m.state === "done_unseen";
  const word = m.state === "background" ? jobsWord(m) : stateWord(m, st.word);
  const title = fit(cleanTitle(m.title), ROW.right - ROW.left, SS.title, 400);
  const border =
    frame === "thick"
      ? stripTint(color) + stripFrame("thick", color)
      : frame === "thin"
        ? stripFrame("thin", color)
        : m.state === "no_signal"
          ? stripFrame("dashed", C.faint)
          : "";
  return stripDoc(
    border +
      glyph(st.glyph, color, { x: ROW.left, y: 12, size: 18, filled }) +
      text("vt-state-word", 38, ROW.state, word, SS.word, 700, color) +
      text(
        "vt-position",
        ROW.right,
        ROW.state - 1,
        `${shown.index}/${shown.total}`,
        SS.side,
        400,
        C.muted,
        "end",
      ) +
      text(
        "vt-title",
        ROW.left,
        ROW.title,
        title,
        SS.title,
        400,
        m.state === "no_signal" ? C.muted : C.ink,
      ) +
      (m.flash
        ? text("vt-jump", ROW.left, ROW.foot, FLASH_TEXT[m.flash], SS.detail, 400, C.ink)
        : clockAndJobs(m)) +
      origin(m, ROW.right, ROW.foot, SS.detail),
  );
}
