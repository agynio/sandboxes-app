/**
 * Tab bookkeeping, kept out of the component so the numbering rule is testable.
 *
 * A tab's `ordinal` is fixed when it opens and is never reused. Numbering by
 * position instead renames the shells you kept — close Shell 2 of three and
 * Shell 3 becomes Shell 2, so the tab under the cursor is now a different one
 * from the one being read.
 */

export type TerminalTab = { id: number; ordinal: number };

export function openTab(tabs: TerminalTab[], id: number): TerminalTab[] {
  return [...tabs, { id, ordinal: id }];
}

export type CloseResult = {
  tabs: TerminalTab[];
  /** Unchanged unless the closed tab was the active one. */
  activeId: number;
};

export function closeTab(tabs: TerminalTab[], id: number, activeId: number): CloseResult {
  // The last shell is the page; closing it would leave nothing to look at.
  if (tabs.length <= 1) return { tabs, activeId };
  const index = tabs.findIndex((tab) => tab.id === id);
  if (index === -1) return { tabs, activeId };

  const remaining = tabs.filter((tab) => tab.id !== id);
  if (activeId !== id) return { tabs: remaining, activeId };

  // Focus falls to the neighbour on the left, which is where the eye already is.
  const next = remaining[index - 1] ?? remaining[0];
  return { tabs: remaining, activeId: next.id };
}

/** What a tab is called when its shell announces nothing. */
export function fallbackLabel(tab: TerminalTab): string {
  return `Shell ${tab.ordinal}`;
}

/**
 * Moves a tab to a position, where `toIndex` is its index in the result.
 * Returns the original array when nothing would change, so a drag that hovers
 * its own tab does not churn React state on every dragover event.
 */
export function moveTab(tabs: TerminalTab[], id: number, toIndex: number): TerminalTab[] {
  const from = tabs.findIndex((tab) => tab.id === id);
  if (from === -1) return tabs;
  const to = Math.max(0, Math.min(toIndex, tabs.length - 1));
  if (from === to) return tabs;

  const next = [...tabs];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/**
 * The index a pointer at `x` is over, given each tab's horizontal midpoint in
 * display order. Midpoints rather than edges: a tab takes the position once
 * the pointer is past half of it, which is what makes the swap feel like it
 * happens when it looks like it should.
 */
export function indexForPointer(centers: number[], x: number): number {
  if (centers.length === 0) return 0;
  let index = 0;
  for (const center of centers) {
    if (x <= center) break;
    index++;
  }
  return Math.min(index, centers.length - 1);
}
