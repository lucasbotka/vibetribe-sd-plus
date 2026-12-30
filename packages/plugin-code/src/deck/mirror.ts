import type { KeyBook, KeyFrames } from "@vibetribe/deck";
import type { DeckMirror } from "@vibetribe/hub";
import type { KeyPlacement } from "./keys";
import type { Face } from "./strips";

/**
 * Spec §11.1: exactly the images the surface accepted per key, plus the budget figures. Dials count
 * their own rows from 0, so the page gets them below the keys of their device.
 */
export function deckMirror(
  keys: KeyBook<KeyPlacement>,
  frames: KeyFrames<Face>,
  now: number,
): DeckMirror {
  const all = keys.all();
  const rowOf = (k: KeyPlacement): number =>
    k.controller !== "Encoder"
      ? k.row
      : all
          .filter((o) => o.device === k.device && o.controller !== "Encoder")
          .reduce((below, o) => Math.max(below, o.row + 1), k.row);
  return {
    at: now,
    sentLastSecond: frames.acceptedLastSecond(now),
    pending: frames.pendingCount,
    keys: all.map((k) => ({
      id: k.id,
      role: k.role,
      slot: k.role === "slot" ? keys.indexOf(k.id) : null,
      device: k.device,
      row: rowOf(k),
      column: k.column,
      image: frames.imageOf(k.id),
      sentAt: frames.atOf(k.id),
    })),
  };
}
