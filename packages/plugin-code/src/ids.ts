import type { KeyRole } from "./deck/keys";

/** Plugin UUID (spec §13, domain h2k.dev); the .sdPlugin directory carries the same name. */
export const PLUGIN_UUID = "dev.h2k.vibetribe";

/** One Stream Deck action per role; the manifest lists exactly these. */
export const ACTION_UUIDS: Record<KeyRole, string> = {
  slot: `${PLUGIN_UUID}.slot`,
  inbox: `${PLUGIN_UUID}.inbox`,
  limit5h: `${PLUGIN_UUID}.limit-5h`,
  limitWeek: `${PLUGIN_UUID}.limit-week`,
  extra: `${PLUGIN_UUID}.extra`,
  status: `${PLUGIN_UUID}.status`,
  home: `${PLUGIN_UUID}.home`,
  credits: `${PLUGIN_UUID}.credits`,
  limitsDial: `${PLUGIN_UUID}.limits-dial`,
  sessionsDial: `${PLUGIN_UUID}.sessions-dial`,
};

/** `Name` of the manifest's profile entry; `switchToProfile` takes exactly this string. */
export const BUNDLED_PROFILE = "profiles/VibeTribe";

/** `Name` of the profile entry for the Stream Deck + (8 keys, 4 dials). */
export const PLUS_PROFILE = "profiles/VibeTribe Plus";
