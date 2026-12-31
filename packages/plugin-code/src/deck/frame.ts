import { FRAME_PRIORITY, type FramePriority } from "@vibetribe/deck";
import type { SessionTile, StripTile } from "@vibetribe/render/sessions";

/**
 * What a tile says apart from its clocks: wait and run times (slot, inbox top and sessions strip),
 * breathing level, reset countdown and the stale/reset notes change without any event. Only a change of this signature
 * is a state frame. A forecast has no clock but its note.
 */
export function contentSignature(tile: SessionTile | StripTile): string {
  const copy: Record<string, unknown> = { ...tile };
  const clockless = (m: { resetIn?: string | null; note?: string | null }) => ({
    ...m,
    resetIn: null,
    note: null,
  });
  if (tile.kind === "slot") {
    delete copy.wait;
    delete copy.run;
    delete copy.level;
    delete copy.tick;
  } else if (tile.kind === "inbox") {
    if (tile.top) copy.top = { ...tile.top, wait: null };
  } else if (tile.kind === "limit") {
    delete copy.resetIn;
    delete copy.note;
  } else if (tile.kind === "limits") {
    // the pace marker moves with the time, like a clock
    copy.fiveHour = { ...clockless(tile.fiveHour), pacePct: null };
    copy.week = { ...clockless(tile.week), pacePct: null };
  } else if (tile.kind === "extra" || tile.kind === "forecast") {
    delete copy.note;
  } else if (tile.kind === "sessions") {
    if (tile.shown)
      copy.shown = { ...tile.shown, session: { ...tile.shown.session, wait: null, run: null } };
  } else if (tile.kind === "home") {
    if (tile.top) copy.top = { state: tile.top.state };
  }
  return JSON.stringify(copy);
}

/**
 * A changed content signature is a state frame. Otherwise the frame is a breath step of a
 * breathing key, a working-dot step, or a clock: none of them may eat the breathing headroom.
 */
export function framePriority(
  tile: SessionTile | StripTile,
  changed: boolean,
  breathes: boolean,
): FramePriority {
  if (changed) return FRAME_PRIORITY.state;
  if (breathes) return FRAME_PRIORITY.breathe;
  // dots over budget already stand still (`planFrames`), so what is left of a working key is its clock
  return tile.kind === "slot" && tile.state === "working" && tile.run == null
    ? FRAME_PRIORITY.working
    : FRAME_PRIORITY.clock;
}
