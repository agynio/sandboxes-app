import { useCallback, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { SandboxTerminal } from '@/components/SandboxTerminal';
import {
  closeTab as closeTabState,
  fallbackLabel,
  indexForPointer,
  moveTab,
  openTab,
  type TerminalTab,
} from '@/lib/terminalTabs';
import { cn } from '@/lib/utils';

/**
 * Several shells in one sandbox, as any terminal emulator gives you.
 *
 * A sandbox supports concurrent sessions, so each tab is an independent
 * ticket, WebSocket and PTY. Background tabs stay mounted rather than being
 * torn down and rebuilt on return: the protocol has no resume, so unmounting
 * one would kill its shell and lose its scrollback.
 */

export function SandboxTerminalTabs({ workloadId }: { workloadId: string }) {
  const nextId = useRef(2);
  const [tabs, setTabs] = useState<TerminalTab[]>([{ id: 1, ordinal: 1 }]);
  const [activeId, setActiveId] = useState(1);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ id: number; startX: number; moved: boolean } | null>(null);
  // A drag ends with a pointerup over the tab, which the browser then reports
  // as a click; without this, dropping a tab would also select it.
  const suppressClickRef = useRef(false);
  // What each shell announces about itself, keyed by tab.
  const [labels, setLabels] = useState<Record<number, string>>({});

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
    setTabs((current) => openTab(current, id));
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

  /**
   * Dragging is done with pointer events rather than HTML5 drag and drop.
   * Native drag paints a translucent snapshot of the element under the cursor
   * and animates it back to where it started whenever a drop is not accepted —
   * which is every drop here, since reordering live means the tab under the
   * cursor is the dragged one. Pointer events have neither behaviour, and work
   * the same for touch.
   */
  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>, id: number) => {
    if (event.button !== 0) return;
    // The close button is not a drag handle.
    if ((event.target as HTMLElement).closest('[data-tab-close]')) return;
    dragRef.current = { id, startX: event.clientX, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag) return;
      // A few pixels of slop, so a click with an unsteady hand stays a click.
      if (!drag.moved && Math.abs(event.clientX - drag.startX) < 4) return;
      if (!drag.moved) {
        drag.moved = true;
        setDraggingId(drag.id);
      }
      const strip = stripRef.current;
      if (!strip) return;
      const centers = Array.from(strip.querySelectorAll<HTMLElement>('[data-tab-id]')).map((element) => {
        const rect = element.getBoundingClientRect();
        return rect.left + rect.width / 2;
      });
      reorder(drag.id, indexForPointer(centers, event.clientX));
    },
    [reorder],
  );

  const handlePointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    setDraggingId(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (drag?.moved) suppressClickRef.current = true;
  }, []);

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
        ref={stripRef}
        className="flex select-none items-center gap-1 border-b border-border bg-muted/40 px-2"
        role="tablist"
        aria-label="Terminal sessions"
        data-testid="terminal-tabs"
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
              data-tab-id={tab.id}
              style={{ touchAction: 'none' }}
              onPointerDown={(event) => handlePointerDown(event, tab.id)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={cn(
                'group flex cursor-grab items-center gap-1 rounded-t-md border-b-2 px-3 py-1.5 text-sm transition-colors active:cursor-grabbing',
                isActive
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
                // The tab itself moves, so it only needs to read as held.
                draggingId === tab.id && 'bg-muted',
              )}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  if (suppressClickRef.current) {
                    suppressClickRef.current = false;
                    return;
                  }
                  setActiveId(tab.id);
                }}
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
                  data-tab-close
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
              active={tab.id === activeId}
              onLabelChange={(label) => setLabel(tab.id, label)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
