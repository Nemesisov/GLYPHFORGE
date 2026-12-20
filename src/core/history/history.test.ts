import { describe, expect, it } from 'vitest';
import { History } from './history';

describe('History', () => {
  it('undoes and redoes', () => {
    const h = new History<number>();
    h.record(0, null, 0);
    h.record(1, null, 10);
    expect(h.undo(2)).toBe(1);
    expect(h.undo(1)).toBe(0);
    expect(h.undo(0)).toBeNull();
    expect(h.redo(0)).toBe(1);
    expect(h.redo(1)).toBe(2);
    expect(h.canRedo).toBe(false);
  });

  it('merges rapid changes of the same control', () => {
    const h = new History<number>(100, 600);
    h.record(0, 'slider', 0);
    h.record(1, 'slider', 100);
    h.record(2, 'slider', 300);
    h.record(3, 'other', 400);
    expect(h.undo(4)).toBe(3);
    expect(h.undo(3)).toBe(0);
    expect(h.canUndo).toBe(false);
  });

  it('starts a new step after the merge window and clears redo on change', () => {
    const h = new History<number>(100, 600);
    h.record(0, 'a', 0);
    h.record(1, 'a', 1000);
    expect(h.undo(2)).toBe(1);
    h.record(1, 'b', 2000);
    expect(h.canRedo).toBe(false);
  });

  it('respects the limit', () => {
    const h = new History<number>(3);
    for (let i = 0; i < 10; i++) h.record(i, null, i * 1000);
    expect(h.undo(10)).toBe(9);
    expect(h.undo(9)).toBe(8);
    expect(h.undo(8)).toBe(7);
    expect(h.undo(7)).toBeNull();
  });
});
