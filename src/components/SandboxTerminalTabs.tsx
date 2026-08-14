import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { timestampDate, timestampFromDate } from '@bufbuild/protobuf/wkt';
import { agentsClient } from '@/api/client';
import { SandboxTerminal } from '@/components/SandboxTerminal';
import {
  closeTab as closeTabState,
  fallbackLabel,
  lastActiveTab,
  moveTab,
  newShellId,
  openTab,
  type TerminalTab,
} from '@/lib/terminalTabs';
import { cn } from '@/lib/utils';

/**
 * Several shells in one sandbox, as any terminal emulator gives you.
 *
 * A sandbox supports concurrent sessions, so each tab is an independent
 * ticket, WebSocket and PTY. Background tabs stay mounted rather than being
 * torn down and rebuilt on return: unmounting one drops its scrollback even
 * where the shell behind it survives.
 *
 * Which tabs exist is the platform's record, not this page's. Each names a
 * shell, and in an environment with persistent shells reopening the page
 * returns to the same ones with their work still running; in one without, the
 * names cost nothing and every tab is a fresh shell.
 */

export function SandboxTerminalTabs({
  workloadId,
  sandboxId,
}: {
  workloadId: string;
  sandboxId?: string;
}) {
  const nextId = useRef(2);
  const [tabs, setTabs] = useState<TerminalTab[]>([
    { id: 1, ordinal: 1, shellId: newShellId() },
  ]);
  const [layoutVersion, setLayoutVersion] = useState<bigint>(0n);
  const layoutLoaded = useRef(false);
  const [activeId, setActiveId] = useState(1);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  // The order to restore if the drag is cancelled rather than dropped.
  const orderBeforeDragRef = useRef<TerminalTab[] | null>(null);
  const droppedRef = useRef(false);
  // What each shell announces about itself, keyed by tab.
  const [labels, setLabels] = useState<Record<number, string>>({});

  const layoutQuery = useQuery({
    queryKey: ['sandbox-layout', sandboxId],
    queryFn: () => agentsClient.getSandboxLayout({ sandboxId: sandboxId! }),
    enabled: Boolean(sandboxId),
    staleTime: Infinity,
  });

  // Applied once. A later refetch must not yank tabs out from under someone
  // mid-keystroke; convergence across devices is a separate concern.
  useEffect(() => {
    const layout = layoutQuery.data?.layout;
    if (!layout || layoutLoaded.current) return;
    layoutLoaded.current = true;
    setLayoutVersion(layout.version);
    if (layout.tabs.length === 0) return;
    const restored = layout.tabs.map((tab, index) => ({
      id: index + 1,
      ordinal: tab.number || index + 1,
      shellId: tab.shellId,
      cwd: tab.cwd,
      lastAttachedAt: tab.lastAttachedAt ? timestampDate(tab.lastAttachedAt) : undefined,
    }));
    nextId.current = restored.length + 1;
    setTabs(restored);
    // The shell you were in, not the leftmost one.
    setActiveId((lastActiveTab(restored) ?? restored[0]).id);
  }, [layoutQuery.data]);

  // Written on every change to the set, so a reload or another device sees the
  // same strip. Failure is not surfaced: losing the record costs the tab names
  // on the next visit, not the session in front of you.
  useEffect(() => {
    if (!sandboxId || !layoutLoaded.current) return;
    let cancelled = false;
    void agentsClient
      .setSandboxLayout({
        sandboxId,
        version: layoutVersion,
        tabs: tabs.map((tab) => ({
          shellId: tab.shellId,
          number: tab.ordinal,
          cwd: tab.cwd,
          lastAttachedAt: tab.lastAttachedAt ? timestampFromDate(tab.lastAttachedAt) : undefined,
        })),
      })
      .then((response) => {
        if (!cancelled && response.layout) setLayoutVersion(response.layout.version);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [tabs, sandboxId]);

  // Looking at a tab is what makes it the one to reopen on, so the stamp moves
  // with the selection rather than with attaching -- every tab holds a session
  // the whole time the page is open.
  const selectTab = useCallback((id: number) => {
    setActiveId(id);
    setTabs((current) => {
      const target = current.find((tab) => tab.id === id);
      if (!target) return current;
      return current.map((tab) => (tab.id === id ? { ...tab, lastAttachedAt: new Date() } : tab));
    });
  }, []);

  const setLabel = useCallback((id: number, label: string | null) => {
    setLabels((current) => {
      if (!label) {
        if (!(id in current)) return current;
        const { [id]: _dropped, ...rest } = current;
        return rest;
      }
      if (current[id] === label) return current;
      return { ...current, [id]: label };
    });
  }, []);

  const addTab = useCallback(() => {
    const id = nextId.current++;
    setTabs((current) => openTab(current, id).map((tab) => (tab.id === id ? { ...tab, lastAttachedAt: new Date() } : tab)));
    setActiveId(id);
  }, []);

  const closeTab = useCallback(
    (id: number) => {
      const result = closeTabState(tabs, id, activeId);
      if (result.tabs === tabs) return;
      setTabs(result.tabs);
      setActiveId(result.activeId);
      setLabels(({ [id]: _closed, ...rest }) => rest);
    },
    [tabs, activeId],
  );

  const reorder = useCallback((id: number, toIndex: number) => {
    setTabs((current) => moveTab(current, id, toIndex));
  }, []);

  const endDrag = useCallback((dropped: boolean) => {
    if (dropped) droppedRef.current = true;
    setDraggingId(null);
  }, []);

  /**
   * A drag in flight is accepted anywhere on the page, not just over the strip.
   * Releasing somewhere that accepts no drop is what makes the browser animate
   * the drag image back to where the drag began — and by then the tab has
   * already moved, so it flies back to a position that no longer means
   * anything. Accepting everywhere means a release simply leaves the order
   * where dragging put it.
   */
  useEffect(() => {
    if (draggingId === null) return;
    const accept = (event: DragEvent) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    };
    const drop = (event: DragEvent) => {
      event.preventDefault();
      droppedRef.current = true;
      setDraggingId(null);
    };
    document.addEventListener('dragover', accept);
    document.addEventListener('drop', drop);
    return () => {
      document.removeEventListener('dragover', accept);
      document.removeEventListener('drop', drop);
    };
  }, [draggingId]);

  /**
   * Panels render in creation order, never in tab order. Reordering the strip
   * would otherwise move these nodes in the DOM, and moving a live terminal —
   * its canvas, viewport and attached session — is a risk that buys nothing:
   * the panels are stacked on each other, so their order is invisible anyway.
   */
  const panels = useMemo(() => [...tabs].sort((a, b) => a.id - b.id), [tabs]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className="flex select-none items-center gap-1 border-b border-border bg-muted/40 px-2"
        role="tablist"
        aria-label="Terminal sessions"
        data-testid="terminal-tabs"
        onDragOver={(event) => {
          if (draggingId === null) return;
          // The gaps between tabs and the trailing new-shell button are strip,
          // not tab. A release over them still has to be accepted.
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
        }}
        onDrop={(event) => {
          event.preventDefault();
          endDrag(true);
        }}
      >
        {tabs.map((tab, index) => {
          const isActive = tab.id === activeId;
          // A shell that announces nothing -- a bare sh in a minimal image --
          // keeps the number it opened with.
          const fallback = fallbackLabel(tab);
          const label = labels[tab.id] ?? fallback;
          return (
            <div
              key={tab.id}
              draggable
              onDragStart={(event) => {
                orderBeforeDragRef.current = tabs;
                droppedRef.current = false;
                setDraggingId(tab.id);
                event.dataTransfer.effectAllowed = 'move';
                // Firefox starts no drag at all without payload on the transfer.
                event.dataTransfer.setData('text/plain', String(tab.id));
              }}
              onDragOver={(event) => {
                if (draggingId === null) return;
                // Accept the drop before deciding whether anything moves.
                // Skipping this is what makes the browser animate the drag
                // image back to where it started -- and since reordering
                // happens live, the tab under the cursor is usually the
                // dragged one, so that was every release.
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (draggingId === tab.id) return;
                // Reorder live under the cursor rather than drawing an
                // insertion marker: the result is its own preview.
                reorder(draggingId, index);
              }}
              onDrop={(event) => {
                event.preventDefault();
                endDrag(true);
              }}
              onDragEnd={() => {
                // dragend without a drop means the drag was cancelled -- Escape,
                // or the window losing it. Escape should put the tab back.
                if (!droppedRef.current && orderBeforeDragRef.current) {
                  setTabs(orderBeforeDragRef.current);
                }
                orderBeforeDragRef.current = null;
                droppedRef.current = false;
                endDrag(false);
              }}
              className={cn(
                'group flex cursor-grab items-center gap-1 rounded-t-md border-b-2 px-3 py-1.5 text-sm transition-colors active:cursor-grabbing',
                isActive
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
                draggingId === tab.id && 'opacity-50',
              )}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => selectTab(tab.id)}
                // A native drag reaches no keyboard, and a strip that can only
                // be reordered with a mouse cannot be reordered at all by
                // someone not using one.
                onKeyDown={(event) => {
                  if (!event.altKey) return;
                  if (event.key === 'ArrowLeft') {
                    event.preventDefault();
                    reorder(tab.id, index - 1);
                  } else if (event.key === 'ArrowRight') {
                    event.preventDefault();
                    reorder(tab.id, index + 1);
                  }
                }}
                className="max-w-40 truncate"
                title={label === fallback ? undefined : label}
                data-testid={`terminal-tab-${tab.ordinal}`}
              >
                {label}
              </button>
              {tabs.length > 1 ? (
                <button
                  type="button"
                  aria-label={`Close ${label}`}
                  className="rounded opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                  onClick={() => closeTab(tab.id)}
                  data-testid={`terminal-tab-close-${tab.ordinal}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          );
        })}
        <button
          type="button"
          aria-label="New shell"
          className="ml-1 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          onClick={addTab}
          data-testid="terminal-tab-new"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {/* Every tab stays mounted; only the active one is laid out. `hidden`
          would also stop the ResizeObserver, so visibility is done with sizing. */}
      <div className="relative min-h-0 flex-1">
        {panels.map((tab) => (
          <div
            key={tab.id}
            role="tabpanel"
            className={cn('absolute inset-0 flex flex-col', tab.id === activeId ? 'z-10' : 'invisible')}
          >
            <SandboxTerminal
              workloadId={workloadId}
              shellId={tab.shellId}
              shellCwd={tab.cwd}
              active={tab.id === activeId}
              onLabelChange={(label) => setLabel(tab.id, label)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
