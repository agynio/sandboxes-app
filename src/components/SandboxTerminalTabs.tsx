import { useCallback, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { SandboxTerminal } from '@/components/SandboxTerminal';
import { closeTab as closeTabState, fallbackLabel, openTab, type TerminalTab } from '@/lib/terminalTabs';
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

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className="flex items-center gap-1 border-b border-border bg-muted/40 px-2"
        role="tablist"
        aria-label="Terminal sessions"
        data-testid="terminal-tabs"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeId;
          // A shell that announces nothing -- a bare sh in a minimal image --
          // keeps the number it opened with.
          const fallback = fallbackLabel(tab);
          const label = labels[tab.id] ?? fallback;
          return (
            <div
              key={tab.id}
              className={cn(
                'group flex items-center gap-1 rounded-t-md border-b-2 px-3 py-1.5 text-sm transition-colors',
                isActive
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveId(tab.id)}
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
        {tabs.map((tab) => (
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
