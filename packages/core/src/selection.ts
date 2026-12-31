import { compareSeverity } from "./ranking";
import type { SessionView } from "./types";

/** How long a selection lasts after the last `turn` or `hold`. */
export const SELECTION_MS = 15_000;

/** The current session and its place among all sessions, most urgent first. */
export interface SelectedSession {
  session: SessionView;
  /** 1-based */
  index: number;
  total: number;
}

/**
 * One user's place in the list of all sessions, most urgent first. While nothing is selected the
 * most urgent session is current. Call `current` on every change of the sessions: a selected
 * session that left gives way to the one at the place it had at the previous call.
 */
export class SessionSelection {
  #selected: { id: string; place: number; at: number } | null = null;

  /** Null without sessions. */
  current(now: number, views: readonly SessionView[]): SelectedSession | null {
    const list = inOrder(views);
    const place = this.#place(now, list);
    const session = list[place];
    return session ? { session, index: place + 1, total: list.length } : null;
  }

  /** One session down the list (1) or up (-1); at either end the current session stays selected. */
  turn(now: number, step: 1 | -1, views: readonly SessionView[]): void {
    const list = inOrder(views);
    const next = Math.min(this.#place(now, list) + step, list.length - 1);
    this.#select(now, list, Math.max(0, next));
  }

  /** Selects the session with this id; one that is not in the list changes nothing. */
  hold(now: number, id: string, views: readonly SessionView[]): void {
    const list = inOrder(views);
    this.#select(
      now,
      list,
      list.findIndex((v) => v.id === id),
    );
  }

  #select(at: number, list: readonly SessionView[], place: number): void {
    const session = list[place];
    if (session) this.#selected = { id: session.id, place, at };
  }

  /** The current session's place; also ends a selection and moves one whose session left. */
  #place(now: number, list: readonly SessionView[]): number {
    const s = this.#selected;
    if (!s) return 0;
    this.#selected = null;
    const age = now - s.at;
    // a negative age means the clock was set back: the selection is over
    if (age < 0 || age >= SELECTION_MS) return 0;
    const found = list.findIndex((v) => v.id === s.id);
    const place = Math.max(0, found < 0 ? Math.min(s.place, list.length - 1) : found);
    this.#select(s.at, list, place);
    return place;
  }
}

const inOrder = (views: readonly SessionView[]): SessionView[] => [...views].sort(compareSeverity);
