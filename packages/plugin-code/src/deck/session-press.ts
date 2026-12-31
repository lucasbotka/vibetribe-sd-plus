import type { SessionView } from "@vibetribe/core";
import type { PressKind } from "@vibetribe/deck";
import type { KeyFlash } from "@vibetribe/render/sessions";
import { isWebJump } from "../opencode-web";
import { FLASH_MS, type PressFeedback } from "./feedback";
import type { DeckCommand } from "./press";

/**
 * What a press on a session asks for, and the flash it leaves where it was pressed (spec §9):
 * "Open…" for a jump, "No link" for a session without a link.
 */
export class SessionPress {
  readonly #feedback: PressFeedback;
  readonly #jumpUrl: (v: SessionView) => string | null;

  constructor(feedback: PressFeedback, jumpUrl: (v: SessionView) => string | null) {
    this.#feedback = feedback;
    this.#jumpUrl = jumpUrl;
  }

  /** Where one session is shown: short opens it, long only marks it seen. */
  shown(id: string, session: SessionView, kind: PressKind, now: number): DeckCommand[] {
    if (kind === "long") return [{ type: "seen", session }];
    const cmd = this.#open(id, session, this.#jumpUrl(session), true, now);
    // a press without a link still means the user looked (spec §4.4 a)
    return cmd.type === "no_target" ? [cmd, { type: "seen", session }] : [cmd];
  }

  /** The session a short press on the inbox chose. */
  cycled(id: string, session: SessionView, now: number): DeckCommand {
    return this.#open(id, session, this.#inboxUrl(session), false, now);
  }

  /**
   * The inbox session the user stayed on. The press that chose it has already jumped there (no
   * second jump); a session without a link was never shown.
   */
  landed(session: SessionView): DeckCommand[] {
    return this.#inboxUrl(session) === null ? [] : [{ type: "landed", session }];
  }

  /** The inbox opens no web page: it would open one per cycle step. */
  #inboxUrl(session: SessionView): string | null {
    const url = this.#jumpUrl(session);
    return url !== null && isWebJump(url) ? null : url;
  }

  #open(
    id: string,
    session: SessionView,
    url: string | null,
    markSeen: boolean,
    now: number,
  ): DeckCommand {
    const kind: KeyFlash = url === null ? "no_target" : "jumping";
    this.#feedback.flash(id, kind, session.id, now + FLASH_MS[kind]);
    return url === null ? { type: "no_target", session } : { type: "jump", session, url, markSeen };
  }
}
