import streamDeck, {
  type DialDownEvent,
  type DialRotateEvent,
  type DialUpEvent,
  type KeyDownEvent,
  type KeyUpEvent,
  SingletonAction,
  type TouchTapEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import { PressTracker } from "@vibetribe/deck";
import type { DeckController } from "./compose";
import { KEY_ROLES, type KeyRole } from "./deck/keys";
import { savedView } from "./deck/views";
import { ACTION_UUIDS } from "./ids";

/**
 * SDK adapter for one role, on keys and dials alike. `manifestId` is what `registerAction` routes
 * on; the `@action` decorator only sets this same field, so one class serves all roles without
 * subclasses. A dial press (push, or a touch on its strip) reaches the deck as a key press would;
 * every rotation event reaches it as a turn, and the deck decides which role turns.
 */
export class VibeTribeAction extends SingletonAction {
  override readonly manifestId: string;
  readonly #role: KeyRole;
  readonly #deck: DeckController;
  readonly #presses = new PressTracker();
  readonly #now: () => number;

  constructor(role: KeyRole, deck: DeckController, now: () => number = Date.now) {
    super();
    this.manifestId = ACTION_UUIDS[role];
    this.#role = role;
    this.#deck = deck;
    this.#now = now;
  }

  override onWillAppear(ev: WillAppearEvent): void {
    if (ev.action.isDial()) {
      const { row, column } = ev.action.coordinates;
      this.#deck.keyAppeared({
        id: ev.action.id,
        role: this.#role,
        device: ev.action.device.id,
        row,
        column,
        controller: "Encoder",
        ...(this.#role === "limitsDial" ? { view: savedView(ev.payload.settings) } : {}),
      });
      return;
    }
    // multi-action children have no grid position and never show our images
    if (!ev.action.isKey() || ev.action.isInMultiAction()) return;
    const c = ev.action.coordinates;
    if (!c) return;
    this.#deck.keyAppeared({
      id: ev.action.id,
      role: this.#role,
      device: ev.action.device.id,
      row: c.row,
      column: c.column,
      // the home key leads into the bundled profile, which exists only for one device type
      ...(this.#role === "home"
        ? { deviceType: ev.action.device.type, back: ev.payload.settings.back === true }
        : {}),
    });
  }

  override onWillDisappear(ev: WillDisappearEvent): void {
    // a key that vanishes while held never reports its key-up; the press must not outlive it
    this.#presses.cancel(ev.action.id);
    this.#deck.keyDisappeared(ev.action.id);
  }

  override onKeyDown(ev: KeyDownEvent): void {
    this.#presses.down(ev.action.id, this.#now());
  }

  override onKeyUp(ev: KeyUpEvent): void {
    this.#released(ev.action.id);
  }

  override onDialDown(ev: DialDownEvent): void {
    this.#presses.down(ev.action.id, this.#now());
    this.#deck.pushed(ev.action.id);
  }

  override onDialUp(ev: DialUpEvent): void {
    this.#released(ev.action.id);
  }

  override onDialRotate(ev: DialRotateEvent): void {
    this.#deck.turn(ev.action.id, ev.payload.ticks);
  }

  /** The app tells a held touch apart itself. */
  override onTouchTap(ev: TouchTapEvent): void {
    this.#deck.press(ev.action.id, ev.payload.hold ? "long" : "short");
  }

  #released(id: string): void {
    const kind = this.#presses.up(id, this.#now());
    if (kind) this.#deck.press(id, kind);
  }
}

/**
 * Registers one action per role; must run before `streamDeck.connect()`. `register` is a seam
 * for tests; the default hands the action to the SDK.
 */
export function registerActions(
  deck: DeckController,
  register: (action: SingletonAction) => void = (a) => streamDeck.actions.registerAction(a),
): void {
  for (const role of KEY_ROLES) register(new VibeTribeAction(role, deck));
}
