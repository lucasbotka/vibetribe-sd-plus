import type { SessionView } from "@vibetribe/core";
import type { JumpRecord } from "@vibetribe/hub";
import type { JumpResult } from "./opener";

/** Jumps kept for the mirror on /debug/keys. */
export const JUMP_LOG_SIZE = 10;

/** Sessions whose last jump is remembered for an inbox landing; also caps the inbox jumps kept for the focus. */
export const LAST_JUMP_CAP = 100;

export type JumpOutcome = JumpResult | "pending" | "no_target";

/**
 * What the composition remembers of jumps: the latest ones for the mirror, and the last outcome
 * per session, so an inbox landing never counts a failed jump as seen.
 */
export class JumpLog {
  readonly #records: JumpRecord[] = [];
  readonly #last = new Map<string, JumpOutcome>();

  record(at: number, session: SessionView, url: string | null, result: JumpRecord["result"]): void {
    this.#records.push({ at, session: session.id, title: session.title, url, result });
    if (this.#records.length > JUMP_LOG_SIZE) this.#records.shift();
  }

  /** The latest jumps, oldest first. */
  records(): JumpRecord[] {
    return [...this.#records];
  }

  /** Bounded: only the latest sessions matter for a landing 5 s later. */
  setLast(sessionId: string, outcome: JumpOutcome): void {
    this.#last.delete(sessionId);
    this.#last.set(sessionId, outcome);
    if (this.#last.size > LAST_JUMP_CAP) this.#last.delete(this.#last.keys().next().value ?? "");
  }

  last(sessionId: string): JumpOutcome | undefined {
    return this.#last.get(sessionId);
  }
}
