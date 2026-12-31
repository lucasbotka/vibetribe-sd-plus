import type { BundledProfile } from "@vibetribe/deck";
import type { KeyRole } from "./deck/keys";
import { BUNDLED_PROFILE, PLUS_PROFILE } from "./ids";

/** One profile per device type. The `back` key is a home key that leads back to the previous profile. */
export const PROFILES: readonly BundledProfile<KeyRole>[] = [
  {
    entry: BUNDLED_PROFILE,
    displayName: "VibeTribe",
    deviceType: 0,
    layout: [
      ["back", "inbox", "limit5h", "limitWeek", "extra"],
      ["status", "slot", "slot", "slot", "slot"],
      ["slot", "slot", "slot", "slot", "slot"],
    ],
    seed: "",
  },
  {
    entry: PLUS_PROFILE,
    displayName: "VibeTribe Plus",
    deviceType: 7,
    layout: [
      ["back", "inbox", "slot", "slot"],
      ["slot", "slot", "slot", "slot"],
    ],
    dials: ["sessionsDial", "limitsDial", "extra", "status"],
    seed: "plus-",
  },
];

/** The profile bundled for devices of `deviceType`, or null when none is made for them. */
export function profileOfDevice(deviceType: number | undefined): BundledProfile<KeyRole> | null {
  return PROFILES.find((p) => p.deviceType === deviceType) ?? null;
}
