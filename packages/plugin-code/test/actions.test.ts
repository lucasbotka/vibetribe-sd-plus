import type {
  DialDownEvent,
  DialRotateEvent,
  DialUpEvent,
  KeyDownEvent,
  KeyUpEvent,
  TouchTapEvent,
  WillAppearEvent,
  WillDisappearEvent,
} from "@elgato/streamdeck";
import type { PressKind } from "@vibetribe/deck";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerActions, VibeTribeAction } from "../src/actions";
import type { DeckController } from "../src/compose";
import { KEY_ROLES, type KeyPlacement } from "../src/deck/keys";
import { ACTION_UUIDS } from "../src/ids";

class FakeDeck implements DeckController {
  readonly appeared: KeyPlacement[] = [];
  readonly gone: string[] = [];
  readonly presses: [string, PressKind][] = [];
  readonly turns: [string, number][] = [];
  /** ids of pushes, each with the number of presses before it */
  readonly pushes: [string, number][] = [];
  keyAppeared(p: KeyPlacement): void {
    this.appeared.push(p);
  }
  keyDisappeared(id: string): void {
    this.gone.push(id);
  }
  press(id: string, kind: PressKind): void {
    this.presses.push([id, kind]);
  }
  pushed(id: string): void {
    this.pushes.push([id, this.presses.length]);
  }
  turn(id: string, ticks: number): void {
    this.turns.push([id, ticks]);
  }
}

interface Opts {
  id?: string;
  coordinates?: { row: number; column: number };
  multi?: boolean;
  isKey?: boolean;
  isDial?: boolean;
  deviceType?: number;
  hold?: boolean;
  ticks?: number;
  settings?: Record<string, unknown> | null;
}
const ev = <T>(o: Opts = {}): T =>
  ({
    action: {
      id: o.id ?? "k1",
      device: { id: "dev1", type: o.deviceType },
      coordinates: o.coordinates,
      isKey: () => o.isKey ?? !o.isDial,
      isDial: () => o.isDial ?? false,
      isInMultiAction: () => o.multi ?? false,
    },
    payload: {
      settings: o.settings === undefined ? {} : o.settings,
      hold: o.hold ?? false,
      ticks: o.ticks,
    },
  }) as unknown as T;

function setup() {
  const deck = new FakeDeck();
  let t = 0;
  const a = new VibeTribeAction("slot", deck, () => t);
  return {
    deck,
    a,
    at: (ms: number) => {
      t = ms;
    },
  };
}

describe("VibeTribeAction", () => {
  it("routes on the manifest id of its role", () => {
    expect(new VibeTribeAction("limit5h", new FakeDeck()).manifestId).toBe(ACTION_UUIDS.limit5h);
  });

  it("reports a visible key with its coordinates", () => {
    const { a, deck } = setup();
    a.onWillAppear(ev<WillAppearEvent>({ coordinates: { row: 1, column: 2 } }));
    expect(deck.appeared).toEqual([{ id: "k1", role: "slot", device: "dev1", row: 1, column: 2 }]);
  });

  it("the home key reports its device type and whether it is the back key", () => {
    const deck = new FakeDeck();
    const home = new VibeTribeAction("home", deck);
    const coordinates = { row: 2, column: 4 };
    home.onWillAppear(ev<WillAppearEvent>({ coordinates, deviceType: 0 }));
    home.onWillAppear(
      ev<WillAppearEvent>({ id: "k2", coordinates, deviceType: 7, settings: { back: true } }),
    );
    expect(home.manifestId).toBe(ACTION_UUIDS.home);
    expect(deck.appeared).toEqual([
      { id: "k1", role: "home", device: "dev1", row: 2, column: 4, deviceType: 0, back: false },
      { id: "k2", role: "home", device: "dev1", row: 2, column: 4, deviceType: 7, back: true },
    ]);
  });

  it("only the home key reports its device type and back setting", () => {
    const deck = new FakeDeck();
    new VibeTribeAction("status", deck).onWillAppear(
      ev<WillAppearEvent>({
        coordinates: { row: 0, column: 1 },
        deviceType: 7,
        settings: { back: true },
      }),
    );
    expect(deck.appeared).toEqual([
      { id: "k1", role: "status", device: "dev1", row: 0, column: 1 },
    ]);
  });

  it("skips multi-action children, keys without coordinates and non-keys", () => {
    const { a, deck } = setup();
    a.onWillAppear(ev<WillAppearEvent>({ coordinates: { row: 0, column: 0 }, multi: true }));
    a.onWillAppear(ev<WillAppearEvent>({}));
    a.onWillAppear(ev<WillAppearEvent>({ coordinates: { row: 0, column: 0 }, isKey: false }));
    expect(deck.appeared).toEqual([]);
  });

  it("turns key down/up into short and long presses", () => {
    const { a, deck, at } = setup();
    at(1000);
    a.onKeyDown(ev<KeyDownEvent>());
    at(1100);
    a.onKeyUp(ev<KeyUpEvent>());
    at(2000);
    a.onKeyDown(ev<KeyDownEvent>());
    at(2700);
    a.onKeyUp(ev<KeyUpEvent>());
    expect(deck.presses).toEqual([
      ["k1", "short"],
      ["k1", "long"],
    ]);
  });

  it("ignores an up without a down", () => {
    const { a, deck } = setup();
    a.onKeyUp(ev<KeyUpEvent>());
    expect(deck.presses).toEqual([]);
  });

  it("a held key that disappears, reappears and is released is no long press", () => {
    const { a, deck, at } = setup();
    const coordinates = { row: 0, column: 0 };
    at(0);
    a.onWillAppear(ev<WillAppearEvent>({ coordinates }));
    a.onKeyDown(ev<KeyDownEvent>());
    at(100);
    a.onWillDisappear(ev<WillDisappearEvent>());
    at(5000);
    a.onWillAppear(ev<WillAppearEvent>({ coordinates }));
    a.onKeyUp(ev<KeyUpEvent>());
    expect(deck.gone).toEqual(["k1"]);
    expect(deck.presses).toEqual([]);
  });
});

describe("dials", () => {
  const dialSetup = (role: "sessionsDial" | "limitsDial" | "extra" | "status" = "status") => {
    const deck = new FakeDeck();
    let t = 0;
    const a = new VibeTribeAction(role, deck, () => t);
    return {
      deck,
      a,
      at: (ms: number) => {
        t = ms;
      },
    };
  };
  const coordinates = { row: 0, column: 2 };

  it("a dial appears with its index as column and the Encoder controller", () => {
    const { a, deck } = dialSetup("extra");
    a.onWillAppear(ev<WillAppearEvent>({ coordinates, isDial: true }));
    expect(deck.appeared).toEqual([
      { id: "k1", role: "extra", device: "dev1", row: 0, column: 2, controller: "Encoder" },
    ]);
    a.onWillDisappear(ev<WillDisappearEvent>({ isDial: true }));
    expect(deck.gone).toEqual(["k1"]);
  });

  it("the limits dial reports itself as a dial too", () => {
    const { a, deck } = dialSetup("limitsDial");
    a.onWillAppear(ev<WillAppearEvent>({ coordinates: { row: 0, column: 1 }, isDial: true }));
    expect(deck.appeared[0]).toMatchObject({
      role: "limitsDial",
      column: 1,
      controller: "Encoder",
    });
    expect(a.manifestId).toBe(ACTION_UUIDS.limitsDial);
  });

  it("the sessions dial appears without a view, turns and is pressed like the others", () => {
    const { a, deck } = dialSetup("sessionsDial");
    expect(a.manifestId).toBe("dev.h2k.vibetribe.sessions-dial");
    a.onWillAppear(
      ev<WillAppearEvent>({ coordinates, isDial: true, settings: { view: 2, session: "x" } }),
    );
    a.onDialRotate(ev<DialRotateEvent>({ isDial: true, ticks: -2 }));
    a.onTouchTap(ev<TouchTapEvent>({ isDial: true, hold: true }));
    expect(deck.appeared).toEqual([
      { id: "k1", role: "sessionsDial", device: "dev1", row: 0, column: 2, controller: "Encoder" },
    ]);
    expect(deck.turns).toEqual([["k1", -2]]);
    expect(deck.presses).toEqual([["k1", "long"]]);
  });

  it("pushing the dial is a press like a key: short, or long from 600 ms", () => {
    const { a, deck, at } = dialSetup();
    at(1000);
    a.onDialDown(ev<DialDownEvent>({ isDial: true }));
    at(1100);
    a.onDialUp(ev<DialUpEvent>({ isDial: true }));
    a.onDialDown(ev<DialDownEvent>({ isDial: true }));
    at(1800);
    a.onDialUp(ev<DialUpEvent>({ isDial: true }));
    expect(deck.presses).toEqual([
      ["k1", "short"],
      ["k1", "long"],
    ]);
  });

  it("the deck hears of a push when the dial goes down, before the press; not of keys and touches", () => {
    const { a, deck } = dialSetup("sessionsDial");
    a.onDialDown(ev<DialDownEvent>({ isDial: true }));
    expect(deck.pushes).toEqual([["k1", 0]]);
    expect(deck.presses).toEqual([]);
    a.onDialUp(ev<DialUpEvent>({ isDial: true }));
    a.onTouchTap(ev<TouchTapEvent>({ isDial: true }));
    a.onKeyDown(ev<KeyDownEvent>());
    expect(deck.pushes).toHaveLength(1);
    expect(deck.presses).toHaveLength(2);
  });

  it("a tap on the strip is a short press, a held touch a long one", () => {
    const { a, deck } = dialSetup();
    a.onTouchTap(ev<TouchTapEvent>({ isDial: true }));
    a.onTouchTap(ev<TouchTapEvent>({ isDial: true, hold: true }));
    expect(deck.presses).toEqual([
      ["k1", "short"],
      ["k1", "long"],
    ]);
  });

  it("turning a dial reaches the deck with the dial's id and the ticks, and is no press", () => {
    const { a, deck } = dialSetup("limitsDial");
    a.onDialRotate(ev<DialRotateEvent>({ id: "d2", isDial: true, ticks: 3 }));
    a.onDialRotate(ev<DialRotateEvent>({ id: "d2", isDial: true, ticks: -1 }));
    expect(deck.turns).toEqual([
      ["d2", 3],
      ["d2", -1],
    ]);
    expect(deck.presses).toEqual([]);
  });

  it("a limits dial appears with the view saved in its settings", () => {
    const { a, deck } = dialSetup("limitsDial");
    const appear = (id: string, settings?: Record<string, unknown> | null) =>
      a.onWillAppear(ev<WillAppearEvent>({ id, coordinates, isDial: true, settings }));
    appear("saved", { view: 2 });
    appear("fresh");
    appear("none", null);
    appear("text", { view: "1" });
    appear("beyond", { view: 3 });
    appear("fraction", { view: 1.5 });
    expect(deck.appeared.map((p) => [p.id, p.view])).toEqual([
      ["saved", 2],
      ["fresh", 0],
      ["none", 0],
      ["text", 0],
      ["beyond", 0],
      ["fraction", 0],
    ]);
    expect(deck.appeared[0]).toEqual({
      id: "saved",
      role: "limitsDial",
      device: "dev1",
      row: 0,
      column: 2,
      controller: "Encoder",
      view: 2,
    });
  });

  it("only the limits dial reports a view: other dials and keys ignore the setting", () => {
    const deck = new FakeDeck();
    const settings = { view: 2 };
    new VibeTribeAction("extra", deck).onWillAppear(
      ev<WillAppearEvent>({ id: "extra", coordinates, isDial: true, settings }),
    );
    new VibeTribeAction("status", deck).onWillAppear(
      ev<WillAppearEvent>({ id: "status", coordinates, isDial: true, settings }),
    );
    new VibeTribeAction("limit5h", deck).onWillAppear(
      ev<WillAppearEvent>({ id: "key", coordinates, settings }),
    );
    expect(deck.appeared.map((p) => p.id)).toEqual(["extra", "status", "key"]);
    for (const p of deck.appeared) expect("view" in p, p.id).toBe(false);
  });
});

describe("registerActions", () => {
  it("registers one action per role with the manifest ids", () => {
    const registered: VibeTribeAction[] = [];
    registerActions(new FakeDeck(), (a) => registered.push(a as VibeTribeAction));
    expect(registered.map((a) => a.manifestId)).toEqual(KEY_ROLES.map((r) => ACTION_UUIDS[r]));
    expect(registered).toHaveLength(10);
  });

  it("wires each action to its own role", () => {
    const deck = new FakeDeck();
    const registered: VibeTribeAction[] = [];
    registerActions(deck, (a) => registered.push(a as VibeTribeAction));
    registered.forEach((a, i) => {
      a.onWillAppear(ev<WillAppearEvent>({ id: `k${i}`, coordinates: { row: 0, column: i } }));
    });
    expect(deck.appeared.map((p) => p.role)).toEqual([...KEY_ROLES]);
  });
});

describe("default clock", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("measures a 700 ms hold with Date.now as a long press", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const deck = new FakeDeck();
    const a = new VibeTribeAction("slot", deck);
    a.onKeyDown(ev<KeyDownEvent>());
    vi.advanceTimersByTime(700);
    a.onKeyUp(ev<KeyUpEvent>());
    expect(deck.presses).toEqual([["k1", "long"]]);
  });
});
