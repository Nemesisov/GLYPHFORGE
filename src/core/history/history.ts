/**
 * Undo/redo history of immutable snapshots. Rapid changes with the same key (e.g. dragging one
 * slider) are merged into a single undo step.
 */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private lastKey: string | null = null;
  private lastTime = -Infinity;

  constructor(
    private readonly limit = 200,
    private readonly mergeWindowMs = 600,
  ) {}

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /**
   * Call before a change, with the state as it was. `key` identifies the control; consecutive
   * changes with the same key inside the merge window become one step.
   */
  record(before: T, key: string | null = null, now = Date.now()): void {
    const merge = key !== null && key === this.lastKey && now - this.lastTime < this.mergeWindowMs;
    this.lastKey = key;
    this.lastTime = now;
    this.future = [];
    if (merge) return;
    this.past.push(before);
    if (this.past.length > this.limit) this.past.shift();
  }

  /** Returns the state to restore, or null. `current` becomes redoable. */
  undo(current: T): T | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(current);
    this.breakMerge();
    return prev;
  }

  redo(current: T): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(current);
    this.breakMerge();
    return next;
  }

  clear(): void {
    this.past = [];
    this.future = [];
    this.breakMerge();
  }

  /** The next change starts a new undo step even if it uses the same key. */
  breakMerge(): void {
    this.lastKey = null;
  }
}
