import { describe, expect, it } from 'vitest';
import {
  closeTab,
  fallbackLabel,
  indexForPointer,
  moveTab,
  openTab,
  type TerminalTab,
} from '@/lib/terminalTabs';

const three: TerminalTab[] = [
  { id: 1, ordinal: 1 },
  { id: 2, ordinal: 2 },
  { id: 3, ordinal: 3 },
];

describe('tab numbering', () => {
  it('keeps the names of the shells you did not close', () => {
    const { tabs } = closeTab(three, 2, 1);
    expect(tabs.map(fallbackLabel)).toEqual(['Shell 1', 'Shell 3']);
  });

  it('never reuses an ordinal, so a new shell is not a dead one returning', () => {
    const { tabs } = closeTab(three, 2, 1);
    expect(openTab(tabs, 4).map(fallbackLabel)).toEqual(['Shell 1', 'Shell 3', 'Shell 4']);
  });
});

describe('closeTab', () => {
  it('leaves the active tab alone when another one closes', () => {
    expect(closeTab(three, 3, 1).activeId).toBe(1);
  });

  it('falls to the left neighbour when the active tab closes', () => {
    expect(closeTab(three, 2, 2).activeId).toBe(1);
  });

  it('falls to the new first tab when the leftmost closes', () => {
    expect(closeTab(three, 1, 1).activeId).toBe(2);
  });

  it('refuses to close the last shell, which is the page itself', () => {
    const one: TerminalTab[] = [{ id: 5, ordinal: 5 }];
    const result = closeTab(one, 5, 5);
    expect(result.tabs).toBe(one);
    expect(result.activeId).toBe(5);
  });

  it('ignores an id that is not open', () => {
    expect(closeTab(three, 99, 1).tabs).toBe(three);
  });
});

describe('moveTab', () => {
  it('moves a tab left, taking its name with it', () => {
    expect(moveTab(three, 3, 0).map(fallbackLabel)).toEqual(['Shell 3', 'Shell 1', 'Shell 2']);
  });

  it('moves a tab right', () => {
    expect(moveTab(three, 1, 2).map(fallbackLabel)).toEqual(['Shell 2', 'Shell 3', 'Shell 1']);
  });

  it('clamps past either end instead of dropping the tab', () => {
    expect(moveTab(three, 1, -5).map((tab) => tab.id)).toEqual([1, 2, 3]);
    expect(moveTab(three, 1, 99).map((tab) => tab.id)).toEqual([2, 3, 1]);
  });

  it('returns the same array when nothing moves, so dragover does not churn state', () => {
    expect(moveTab(three, 2, 1)).toBe(three);
    expect(moveTab(three, 99, 0)).toBe(three);
  });

  it('leaves reordering independent of which tab is active', () => {
    const reordered = moveTab(three, 3, 0);
    expect(closeTab(reordered, 3, 3).activeId).toBe(1);
  });
});

describe('indexForPointer', () => {
  // Three 100px tabs starting at x=0, so midpoints at 50, 150, 250.
  const centers = [50, 150, 250];

  it('takes a position once the pointer passes half of that tab', () => {
    expect(indexForPointer(centers, 40)).toBe(0);
    expect(indexForPointer(centers, 60)).toBe(1);
    expect(indexForPointer(centers, 160)).toBe(2);
  });

  it('treats the midpoint itself as not yet past', () => {
    expect(indexForPointer(centers, 50)).toBe(0);
    expect(indexForPointer(centers, 150)).toBe(1);
  });

  it('clamps beyond either end rather than running off the strip', () => {
    expect(indexForPointer(centers, -500)).toBe(0);
    expect(indexForPointer(centers, 5000)).toBe(2);
  });

  it('answers for an empty strip without throwing', () => {
    expect(indexForPointer([], 42)).toBe(0);
  });
});
