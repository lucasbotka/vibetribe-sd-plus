import { type SelectedSession, SessionSelection, type SessionView } from "@vibetribe/core";
import type { KeyPlacement } from "./keys";
import { stepOf } from "./views";

/**
 * The selection of each visible sessions dial (ADR 0029). It lives in memory only: a dial that
 * disappears is forgotten and starts again on the most urgent session.
 */
export class SessionDials {
  readonly #selections = new Map<string, SessionSelection>();

  /** Call for every key and dial that appears; only the sessions dial selects. */
  appeared(p: KeyPlacement): void {
    if (p.role === "sessionsDial") this.#selections.set(p.id, new SessionSelection());
  }

  forget(id: string): void {
    this.#selections.delete(id);
  }

  /**
   * One rotation event: one session down the list (ticks > 0) or up (ticks < 0) whatever the number
   * of ticks. False when nothing turned (no ticks, or the id is no visible sessions dial).
   */
  turn(id: string, ticks: number, now: number, views: readonly SessionView[]): boolean {
    const selection = this.#selections.get(id);
    const step = stepOf(ticks);
    if (!selection || step === 0) return false;
    selection.turn(now, step, views);
    return true;
  }

  /** Keeps the session a press on this dial acted on; any other id is ignored. */
  hold(id: string, sessionId: string, now: number, views: readonly SessionView[]): void {
    this.#selections.get(id)?.hold(now, sessionId, views);
  }

  /** What each visible sessions dial shows; call on every change of the sessions (`SessionSelection`). */
  current(now: number, views: readonly SessionView[]): Map<string, SelectedSession | null> {
    return new Map([...this.#selections].map(([id, s]) => [id, s.current(now, views)]));
  }
}
