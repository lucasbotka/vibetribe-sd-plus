import type { HubState } from "@vibetribe/hub";
import type { Variant } from "@vibetribe/render";
import {
  extraTile,
  forecastStrip,
  renderSession,
  renderStrip,
  type SessionTile,
  type StripTile,
  sessionsStrip,
} from "@vibetribe/render/sessions";
import type { KeyPlacement } from "./keys";
import { statusTile } from "./status";
import { limitTileOf, type TileContext, tileFor } from "./tiles";

/** The limits dial on its current view: both windows, or the forecast of one of them. */
function limitsStrip(key: KeyPlacement, state: HubState, ctx: TileContext): StripTile {
  const { limits } = state;
  switch (ctx.viewOf?.(key.id) ?? 0) {
    case 0:
      return {
        kind: "limits",
        fiveHour: limitTileOf("5h", state, ctx),
        week: limitTileOf("Week", state, ctx),
      };
    case 1:
      return forecastStrip(
        limitTileOf("5h", state, ctx),
        limits.fiveHour,
        limits.forecast.fiveHour,
        ctx.timeZone,
      );
    case 2:
      return forecastStrip(
        limitTileOf("Week", state, ctx),
        limits.sevenDay,
        limits.forecast.sevenDay,
        ctx.timeZone,
      );
  }
}

/**
 * What a dial's touch strip segment shows for the given hub state: a session, the limits dial's
 * view, extra usage or source health, from the same models as the keys. Null for a role that has no strip. Pure.
 */
export function stripFor(key: KeyPlacement, state: HubState, ctx: TileContext): StripTile | null {
  switch (key.role) {
    case "sessionsDial":
      return sessionsStrip(ctx.currentOf?.(key.id) ?? null, {
        now: ctx.now,
        clockStepS: ctx.clockStepS ?? 1,
        flash: ctx.flash?.get(key.id) ?? null,
      });
    case "limitsDial":
      return limitsStrip(key, state, ctx);
    case "extra":
      return extraTile(state.limits.extra, state.limits.auth, ctx.timeZone);
    case "status":
      return statusTile(state, ctx.expanded?.has(key.id) ?? false, ctx.platform);
    default:
      return null;
  }
}

/** What one key or dial shows; extra and status have the same model on both, so `on` tells them apart. */
export type Face = { on: "key"; tile: SessionTile } | { on: "strip"; tile: StripTile };

/**
 * A dial (`controller` "Encoder") shows its touch strip segment, a key its tile. A dial whose role
 * has no strip throws: the manifest offers none.
 */
export function faceOf(
  key: KeyPlacement,
  slotIndex: number,
  state: HubState,
  ctx: TileContext,
): Face {
  if (key.controller !== "Encoder") return { on: "key", tile: tileFor(key, slotIndex, state, ctx) };
  const strip = stripFor(key, state, ctx);
  if (!strip) throw new Error(`${key.role} has no touch strip`);
  return { on: "strip", tile: strip };
}

export const renderFace = (face: Face, variant: Variant): string =>
  face.on === "strip" ? renderStrip(face.tile) : renderSession(face.tile, { variant });
