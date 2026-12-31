/**
 * What an action does. Every role is a key except `limitsDial` and `sessionsDial`, which exist only
 * on a dial (Stream Deck +); `extra` and `status` can be either.
 */
export type KeyRole =
  | "slot"
  | "inbox"
  | "limit5h"
  | "limitWeek"
  | "extra"
  | "status"
  | "home"
  | "credits"
  | "limitsDial"
  | "sessionsDial";

export const KEY_ROLES: readonly KeyRole[] = [
  "slot",
  "inbox",
  "limit5h",
  "limitWeek",
  "extra",
  "status",
  "home",
  "credits",
  "limitsDial",
  "sessionsDial",
];

/** What a limits dial shows: 0 both limits, 1 the 5-hour forecast, 2 the weekly forecast. */
export type DialView = 0 | 1 | 2;

/**
 * One visible key or dial: the action instance id plus where it sits. A dial sits in row 0, its
 * column is the dial's index.
 */
export interface KeyPlacement {
  id: string;
  role: KeyRole;
  device: string;
  row: number;
  column: number;
  /** "Encoder": a dial, whose image goes to its touch strip segment; absent: a key */
  controller?: "Encoder";
  /** home keys: the SDK's device type, which decides whether a profile exists */
  deviceType?: number;
  /** home keys: the instance setting of the key inside the bundled profile that leads back */
  back?: boolean;
  /** limits dial: the view its settings held when it appeared (`savedView`); the deck keeps the current one */
  view?: DialView;
}

/** Top row Inbox, 5h, week, Extra, Status; rows 2–3 are slots 1–10. */
export function defaultMk2Layout(device = "mk2"): KeyPlacement[] {
  const top: KeyRole[] = ["inbox", "limit5h", "limitWeek", "extra", "status"];
  const keys: KeyPlacement[] = top.map((role, column) => ({
    id: `${device}:0:${column}`,
    role,
    device,
    row: 0,
    column,
  }));
  for (let row = 1; row <= 2; row++)
    for (let column = 0; column < 5; column++)
      keys.push({ id: `${device}:${row}:${column}`, role: "slot", device, row, column });
  return keys;
}
