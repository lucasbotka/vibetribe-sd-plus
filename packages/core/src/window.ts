export type WindowId = "five_hour" | "seven_day";

export const WINDOW_MS: Record<WindowId, number> = {
  five_hour: 5 * 3_600_000,
  seven_day: 7 * 86_400_000,
};

/** The statusline gives the reset in whole seconds, the endpoint with fractions; windows are hours apart. */
export const SAME_RESET_MS = 60_000;

/** Whether two reset times mean the same window. */
export const sameReset = (a: number | null, b: number | null): boolean =>
  a === b || (a !== null && b !== null && Math.abs(a - b) <= SAME_RESET_MS);
