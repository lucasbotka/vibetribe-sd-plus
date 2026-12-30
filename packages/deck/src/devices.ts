/** Facts about one Stream Deck model; which key does what is the plugin's business. */
export interface DeviceInfo {
  /** `device.type` the Stream Deck SDK reports */
  type: number;
  /** `Device.Model` in a profile manifest */
  model: string;
  columns: number;
  rows: number;
  /** dials, each with a touch strip segment above it; absent: none */
  dials?: number;
}

export const DEVICES: readonly DeviceInfo[] = [
  { type: 0, model: "20GBL9901", columns: 5, rows: 3 },
  { type: 7, model: "20GBD9901", columns: 4, rows: 2, dials: 4 },
];

export function deviceOfType(type: number | undefined): DeviceInfo | null {
  return type === undefined ? null : (DEVICES.find((d) => d.type === type) ?? null);
}
