import { type Removal, SlotTable } from "@vibetribe/core";
import type { KeyBook } from "@vibetribe/deck";
import type { HubState } from "@vibetribe/hub";
import type { KeyPlacement } from "./keys";

/** Spec §6.3: a slot stays reserved 10 s after /clear or /resume. */
export const RESERVATION_MS = 10_000;

/**
 * Which session sits on which slot key. Slots are stable (spec §6.3; KeyBook, SlotTable): new
 * sessions land only on visible keys, and a session that needs attention takes the visible slot of
 * the calmest one.
 */
export class DeckSlots {
  readonly #table = new SlotTable(0);
  readonly #keys: KeyBook<KeyPlacement>;

  constructor(keys: KeyBook<KeyPlacement>) {
    this.#keys = keys;
  }

  /** The session on the slot with this index; null for an empty or unknown slot. */
  idAt(index: number): string | null {
    return this.#table.idAt(index);
  }

  /** Sessions that ended give their slot back; call before `sync`, which fills it again. */
  release(removals: Removal[], now: number): void {
    for (const r of removals) {
      const reserve =
        r.reason === "clear" || r.reason === "resume"
          ? { host: r.key.host, cwd: r.cwd, pid: r.pid, until: now + RESERVATION_MS }
          : undefined;
      this.#table.release(r.id, reserve);
    }
  }

  /**
   * Give back sessions of long-hidden keys, grow the table, fill visible slots, then `promote`.
   * `state` null (no hub state yet) only does the first two.
   */
  sync(state: HubState | null, now: number, promote: boolean): void {
    for (const index of this.#keys.releaseHidden(now)) {
      const id = this.#table.idAt(index);
      if (id !== null) this.#table.release(id);
    }
    const n = this.#keys.indexCount;
    if (n > this.#table.count) this.#table.resize(n);
    if (!state) return;
    const { sessions, pins } = state;
    const visible = (i: number) => this.#keys.isVisibleIndex(i);
    this.#table.sync(sessions, now, visible);
    if (promote) this.#table.promote(sessions, now, visible, pins, this.#keys.settled(now));
  }
}
