import type { DialView, KeyPlacement } from "./keys";

const VIEW_COUNT = 3;

/** The direction of one rotation event; 0 for none (no ticks or a broken count). */
export const stepOf = (ticks: number): -1 | 0 | 1 => (ticks > 0 ? 1 : ticks < 0 ? -1 : 0);

const isView = (v: unknown): v is DialView => v === 0 || v === 1 || v === 2;

/**
 * The view in a dial's saved action settings (key `view`, as `save_view` writes it). Anything but
 * an integer 0 to 2 is the limits view.
 */
export function savedView(settings: unknown): DialView {
  if (typeof settings !== "object" || settings === null) return 0;
  const { view } = settings as { view?: unknown };
  return isView(view) ? view : 0;
}

/**
 * The view of each visible limits dial. It starts from what the dial appeared with and follows the
 * turns; a dial that disappears is forgotten, because its settings tell the view when it returns.
 */
export class DialViews {
  readonly #views = new Map<string, DialView>();

  /** Call for every key and dial that appears; only the limits dial has views. */
  appeared(p: KeyPlacement): void {
    if (p.role === "limitsDial") this.#views.set(p.id, p.view ?? 0);
  }

  forget(id: string): void {
    this.#views.delete(id);
  }

  of(id: string): DialView {
    return this.#views.get(id) ?? 0;
  }

  /**
   * One rotation event: one view forward (ticks > 0) or back (ticks < 0) whatever the number of
   * ticks, wrapping around. Returns the new view; null when nothing turned (no ticks, or the id is
   * no visible limits dial).
   */
  turn(id: string, ticks: number): DialView | null {
    const view = this.#views.get(id);
    const step = stepOf(ticks);
    if (view === undefined || step === 0) return null;
    const next = ((view + step + VIEW_COUNT) % VIEW_COUNT) as DialView;
    this.#views.set(id, next);
    return next;
  }
}
