/** Who hears of a change. A throwing listener must not stop the others or the caller (ingress, tick). */
export class ChangeListeners {
  readonly #fns = new Set<() => void>();
  readonly #onError: ((err: unknown) => void) | undefined;

  constructor(onError?: (err: unknown) => void) {
    this.#onError = onError;
  }

  /** Returns the function that removes the listener again. */
  add(fn: () => void): () => void {
    this.#fns.add(fn);
    return () => {
      this.#fns.delete(fn);
    };
  }

  notify(): void {
    for (const fn of this.#fns) {
      try {
        fn();
      } catch (err) {
        this.#onError?.(err);
      }
    }
  }
}
