/**
 * Port to the deck hardware (spec §3.1 `DeckSurface`); the SDK adapter and the memory surface implement it.
 * `setImage` answers synchronously whether the image was handed over: the SDK only tells us whether
 * the key is visible (its promise resolves on send, not on display), so there is nothing to await.
 * Neither method throws: the adapter logs its failures.
 */
export interface DeckSurface {
  setImage(keyId: string, image: string): boolean;
  openUrl(url: string): void;
  /** The SDK's alert (a triangle) on a key. */
  showAlert(keyId: string): void;
  /** `profile`: a name from the manifest; absent: the previous profile of that device. */
  switchProfile(keyId: string, device: string, profile?: string): void;
}

/** What an action keeps in the Stream Deck app; it comes back in the action's `willAppear`. */
export type ActionSettings = Record<string, string | number | boolean | null>;

/** A deck that also has dials with a touch strip (Stream Deck +). */
export interface DialSurface extends DeckSurface {
  /** The image of a dial's strip segment (the `canvas` of `layouts/strip.json`); answers like `setImage`. */
  setStrip(dialId: string, image: string): boolean;
  /**
   * Replaces all saved settings of a visible dial's action. Never throws and tells nothing back: a
   * write that fails is only logged.
   */
  setSettings(dialId: string, settings: ActionSettings): void;
}
