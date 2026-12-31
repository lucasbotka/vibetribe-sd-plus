import {
  animatedIds,
  InboxCycler,
  type Removal,
  type SessionView,
  waitingInOrder,
} from "@vibetribe/core";
import {
  BREATH_FPS,
  DEFAULT_MAX_FRAMES,
  KeyBook,
  KeyFrames,
  type PressKind,
} from "@vibetribe/deck";
import type { DeckMirror, HubState } from "@vibetribe/hub";
import type { Platform } from "@vibetribe/infra";
import { DEFAULT_VARIANT, type Variant } from "@vibetribe/render";
import { jumpUrlFor } from "../jump/target";
import { PressFeedback, STATUS_EXPANDED_MS } from "./feedback";
import { contentSignature, framePriority } from "./frame";
import type { KeyPlacement } from "./keys";
import { deckMirror } from "./mirror";
import { Motion } from "./motion";
import type { DeckCommand } from "./press";
import { SessionDials } from "./session-dials";
import { SessionPress } from "./session-press";
import { DeckSlots } from "./slots";
import { type Face, faceOf, renderFace } from "./strips";
import { breathingHomes, homeKeyPress, inboxView, limitKeyPress } from "./tiles";
import { DialViews } from "./views";

/** Where an image goes: a key (`setImage`) or a dial's touch strip segment (`setStrip`). */
export type ImageKind = "key" | "strip";

export interface DeckOptions {
  /** Hands one image to one key or dial; true when the surface accepted it. Must not throw (`KeyFrames` sends through it). */
  send: (keyId: string, image: string, kind: ImageKind) => boolean;
  maxFramesPerSecond?: number;
  timeZone?: string;
  /** One line per key whose tile could not be rendered (once until it renders again). */
  log?: (line: string) => void;
  variant?: Variant;
  platform?: Platform;
  /** The link a press opens for a session; null means none. Default: `jumpUrlFor` without a web address. */
  jumpUrl?: (v: SessionView) => string | null;
}

/**
 * Everything between hub state and key images, without the SDK: slot assignment (`DeckSlots`),
 * which tile goes on which key, breathing frames, the image budget, the press seam and the debug
 * mirror. Time is always a parameter.
 */
export class Deck {
  readonly #keys = new KeyBook<KeyPlacement>("slot");
  readonly #slots = new DeckSlots(this.#keys);
  readonly #cycler = new InboxCycler();
  readonly #frames: KeyFrames<Face>;
  readonly #tileOptions: { timeZone?: string; platform?: Platform };
  readonly #feedback = new PressFeedback();
  readonly #views = new DialViews();
  readonly #dials = new SessionDials();
  readonly #motion: Motion;
  readonly #variant: Variant;
  readonly #sessionPress: SessionPress;
  #state: HubState | null = null;

  constructor(o: DeckOptions) {
    this.#tileOptions = { timeZone: o.timeZone, platform: o.platform };
    this.#sessionPress = new SessionPress(this.#feedback, o.jumpUrl ?? ((v) => jumpUrlFor(v)));
    this.#variant = o.variant ?? DEFAULT_VARIANT;
    const max = o.maxFramesPerSecond ?? DEFAULT_MAX_FRAMES;
    this.#motion = new Motion(max);
    this.#frames = new KeyFrames({
      send: (id, image) =>
        o.send(id, image, this.#keys.get(id)?.controller === "Encoder" ? "strip" : "key"),
      max,
      log: o.log ?? (() => {}),
      render: (face) => renderFace(face, this.#variant),
      signature: (face) => contentSignature(face.tile),
      priority: (face, changed, breathes) => framePriority(face.tile, changed, breathes),
      errorText: String,
    });
  }

  get pendingCount(): number {
    return this.#frames.pendingCount;
  }

  /** A key that (re)appears is always redrawn: the app forgets images of hidden keys. */
  keyAppeared(p: KeyPlacement, now: number): void {
    if (!this.#keys.add(p, now)) return;
    this.#views.appeared(p);
    this.#dials.appeared(p);
    this.#frames.forget(p.id);
    // keys of a page reappear one by one: no promotion before update or tick (the first would lose its session)
    this.#slots.sync(this.#state, now, false);
    // the new key and the inbox (overflow count) are state changes; other keys follow the tick
    this.#render(now);
  }

  keyDisappeared(id: string, now: number): void {
    this.#keys.remove(id, now);
    this.#frames.remove(id);
    this.#feedback.forget(id);
    this.#views.forget(id);
    this.#dials.forget(id);
    // a waiting session on the hidden key counts as "+N" at once
    this.#render(now);
  }

  /** New hub state. Removals first (slot release and /clear reservation), then sync, then render. */
  update(state: HubState, removals: Removal[], now: number): void {
    this.#slots.release(removals, now);
    this.#state = state;
    this.#slots.sync(state, now, true);
    this.#render(now);
  }

  /** Called every 250 ms: breathing frames, clocks, inbox landing, then the budgeted flush. */
  tick(now: number): DeckCommand[] {
    this.#slots.sync(this.#state, now, true);
    const out = this.#landing(now);
    this.#render(now);
    this.#frames.flush(now);
    return out;
  }

  /**
   * A dial went down. The strip of a sessions dial can change by itself before the release, so the
   * `press` that follows acts on the session shown now.
   */
  pushed(id: string, now: number): void {
    if (!this.#state) return;
    this.#dials.push(id, this.#frames.subjectOf(id), now, this.#state.sessions);
    this.#render(now);
  }

  press(id: string, kind: PressKind, now: number): DeckCommand[] {
    // InboxCycler contract: settle before every press
    const out = this.#landing(now);
    const key = this.#keys.get(id);
    if (!key || !this.#state) return out;
    const views = this.#state.sessions;
    switch (key.role) {
      case "slot":
      case "sessionsDial": {
        // the session of the last accepted image, not the slot table or the dial's selection: both
        // can change between two frames, and a press must act on what the user saw
        const pushed = this.#dials.release(id);
        const view = this.#view(pushed === undefined ? this.#frames.subjectOf(id) : pushed);
        if (!view) break;
        this.#dials.hold(id, view.id, now, views);
        out.push(...this.#sessionPress.shown(id, view, kind, now));
        break;
      }
      case "inbox": {
        if (kind === "long") {
          for (const v of views)
            if (v.state === "done_unseen") out.push({ type: "seen", session: v });
        } else {
          const target = this.#view(this.#cycler.press(now, waitingInOrder(views)));
          if (target) out.push(this.#sessionPress.cycled(id, target, now));
        }
        break;
      }
      case "limit5h":
      case "limitWeek":
      case "limitsDial":
      case "extra": {
        // the limits dial reloads both windows, as a 5h key does
        const role = key.role === "limitsDial" ? "limit5h" : key.role;
        const cmd = limitKeyPress(role, this.#state.limits, kind, now);
        if (cmd) out.push(cmd);
        break;
      }
      case "status":
        // tap: all sources for 5 s; hold: diagnostics (the debug page)
        if (kind === "short") this.#feedback.expand(id, now + STATUS_EXPANDED_MS);
        else out.push({ type: "open_debug" });
        break;
      case "home":
        if (kind === "short") out.push(homeKeyPress(key));
        break;
      case "credits":
        if (kind === "short") out.push({ type: "open_credits" });
        break;
    }
    this.#render(now);
    return out;
  }

  /**
   * One rotation event of a dial. The sessions dial steps to the next session, the limits dial to
   * its next view, which it asks the adapter to save; every other id does nothing.
   */
  turn(id: string, ticks: number, now: number): DeckCommand[] {
    if (this.#dials.turn(id, ticks, now, this.#state?.sessions ?? [])) {
      this.#render(now);
      return [];
    }
    const view = this.#views.turn(id, ticks);
    if (view === null) return [];
    this.#render(now);
    return [{ type: "save_view", keyId: id, view }];
  }

  /** Spec §6.2: the inbox session the user landed on (5 s without another press). */
  #landing(now: number): DeckCommand[] {
    const view = this.#view(this.#cycler.settle(now));
    return view ? this.#sessionPress.landed(view) : [];
  }

  mirror(now: number): DeckMirror {
    return deckMirror(this.#keys, this.#frames, now);
  }

  #view(id: string | null): SessionView | undefined {
    return id === null ? undefined : this.#state?.sessions.find((v) => v.id === id);
  }

  /**
   * The one render path of update, tick and key changes: every visible key is drawn, and a tile
   * that cannot be rendered only blanks its own key. A key in its refusal backoff is skipped until
   * it ends, so a change in between still counts as one.
   */
  #render(now: number): void {
    const state = this.#state;
    if (!state) return;
    const views = state.sessions;
    const animated = animatedIds(views, now);
    const slotIds = Array.from({ length: this.#keys.indexCount }, (_, i) => this.#slots.idAt(i));
    const shown = new Set(this.#keys.visibleIndexes().map((i) => slotIds[i]));
    const shownViews = views.filter((v) => shown.has(v.id));
    const inbox = inboxView(state, shown, this.#cycler.current(now));
    // only the comfortable inbox shows a clock (the wait of the session it shows)
    const inboxClock =
      this.#variant === "comfortable" && this.#keys.all().some((k) => k.role === "inbox")
        ? inbox.summary.top
        : null;
    // a breathing home key wants as many frames as a breathing slot key
    const homes = breathingHomes(this.#keys.all(), views, animated);
    const demand = [...shownViews, ...homes];
    const onDials = this.#dials.current(now, views);
    const motion = this.#motion.frame(now, {
      shown: demand,
      animated,
      inboxClock,
      jobsReplaceRun: this.#variant === "comfortable",
      strips: [...onDials.values()].flatMap((c) => (c ? [c.session] : [])),
    });
    const sessionOn = (keyId: string): string | null | undefined => {
      const index = this.#keys.indexOf(keyId);
      if (index >= 0) return this.#slots.idAt(index);
      const onDial = onDials.get(keyId);
      return onDial === undefined ? undefined : (onDial?.session.id ?? null);
    };
    // headroom per second: 4 frames per breathing key plus one for state changes
    const breathing = demand.filter((v) => animated.has(v.id)).length;
    this.#frames.setReserve(BREATH_FPS * breathing + 1);
    const ctx = {
      now,
      animated,
      slotIds,
      inbox,
      ...this.#tileOptions,
      ...this.#feedback.active(now, sessionOn),
      viewOf: (id: string) => this.#views.of(id),
      currentOf: (id: string) => onDials.get(id) ?? null,
      tick: motion.tick,
      clockStepS: motion.clockStepS,
    };
    for (const key of this.#keys.all()) {
      if (!this.#frames.due(key.id, now)) continue;
      const slotIndex = key.role === "slot" ? this.#keys.indexOf(key.id) : -1;
      const breathes =
        key.role === "home"
          ? !key.back && homes.length > 0
          : slotIndex >= 0 && animated.has(slotIds[slotIndex] ?? "");
      this.#frames.draw(key.id, () => faceOf(key, slotIndex, state, ctx), {
        subject: sessionOn(key.id),
        breathes,
      });
    }
  }
}
