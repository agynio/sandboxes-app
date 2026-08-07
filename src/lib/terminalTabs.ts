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
