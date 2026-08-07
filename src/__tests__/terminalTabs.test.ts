import { describe, expect, it } from 'vitest';
import { closeTab, fallbackLabel, openTab, type TerminalTab } from '@/lib/terminalTabs';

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
