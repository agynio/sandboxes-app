import { useCallback, useEffect, useRef, useState } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/components/theme-provider';
import { TerminalSession, type TerminalExit, type TerminalSessionState } from '@/lib/terminalSession';
import { deriveTerminalLabel, parseOsc7Cwd } from '@/lib/terminalTitle';
import '@xterm/xterm/css/xterm.css';

/** The proxy resolves this alias to the workload's MAIN-role container. */
const MAIN_CONTAINER = 'main';

/**
 * xterm paints on a canvas and cannot read CSS variables itself, so the theme
 * is resolved from them here.
 */
function readTerminalTheme() {
  const styles = getComputedStyle(document.documentElement);
  const value = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
  const foreground = value('--terminal-foreground', '#E2E8F0');
  return {
    background: value('--terminal-background', '#0F172A'),
    foreground,
    cursor: foreground,
  };
}

type SandboxTerminalProps = {
  workloadId: string;
  containerName?: string;
  /** A background tab stays connected but has no box to measure. */
  active?: boolean;
  /** Reports the label the shell announces, or null when it announces none. */
  onLabelChange?: (label: string | null) => void;
  /** Names the shell this tab returns to across reloads and devices. */
  shellId?: string;
  /** Where a newly created shell starts. */
  shellCwd?: string;
};

export function SandboxTerminal({
  workloadId,
  containerName = MAIN_CONTAINER,
  active = true,
  onLabelChange,
  shellId,
  shellCwd,
}: SandboxTerminalProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const [state, setState] = useState<TerminalSessionState>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [exit, setExit] = useState<TerminalExit | null>(null);
  // The protocol has no resume: reconnecting means a fresh ticket, PTY and
  // shell, so the attempt counter re-runs the whole effect.
  const [attempt, setAttempt] = useState(0);
  const { resolvedTheme } = useTheme();
  // Held in a ref so a new inline callback from the parent cannot restart the
  // session.
  const onLabelChangeRef = useRef(onLabelChange);
  onLabelChangeRef.current = onLabelChange;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !workloadId) return;

    setState('connecting');
    setError(null);
    setExit(null);

    const term = new Terminal({
      convertEol: false,
      cursorBlink: true,
      fontSize: 13,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      scrollback: 5000,
      theme: readTerminalTheme(),
    });
    termRef.current = term;
    const fitAddon = new FitAddon();
    fitRef.current = fitAddon;
    term.loadAddon(fitAddon);
    term.open(host);

    const safeFit = () => {
      try {
        fitAddon.fit();
      } catch {
        // Detached, or no measurable box yet.
      }
    };

    // Fitting synchronously measures a box the browser has not finished laying
    // out, and rows computed from a too-tall box leave the last one clipped by
    // the overflow. A frame later the height is final.
    const initialFit = requestAnimationFrame(safeFit);
    // Cell height is a font metric, so a late webfont changes how many rows fit.
    void document.fonts?.ready.then(safeFit).catch(() => undefined);

    const session = new TerminalSession({
      onOutput: (bytes) => term.write(bytes),
      onExit: (result) => setExit(result),
      onError: (message) => setError(message),
      onStateChange: (next) => setState(next),
    });

    const dataSub = term.onData((data) => session.send(data));
    const resizeSub = term.onResize(({ cols, rows }) => session.resize(cols, rows));

    // What a terminal emulator reads to name a tab: an explicit title, or the
    // working directory the shell reports on each prompt.
    let announcedTitle: string | null = null;
    let announcedCwd: string | null = null;
    const reportLabel = () => onLabelChangeRef.current?.(deriveTerminalLabel(announcedTitle, announcedCwd));

    const titleSub = term.onTitleChange((title) => {
      announcedTitle = title;
      reportLabel();
    });
    const cwdSub = term.parser.registerOscHandler(7, (data) => {
      announcedCwd = parseOsc7Cwd(data);
      reportLabel();
      return true;
    });

    const observer = new ResizeObserver(safeFit);
    observer.observe(host);

    // Measure before opening: the size handed over here is what the PTY is
    // created with, and xterm still reports its 80x24 default until something
    // has fitted it. The frame-later fit below refines it; this stops the
    // session ever starting from a size nothing on screen matches.
    safeFit();
    void session.open({ workloadId, containerName, cols: term.cols, rows: term.rows, shellId, shellCwd });

    return () => {
      cancelAnimationFrame(initialFit);
      observer.disconnect();
      dataSub.dispose();
      resizeSub.dispose();
      titleSub.dispose();
      cwdSub.dispose();
      session.close();
      term.dispose();
      fitRef.current = null;
      termRef.current = null;
    };
    // `active` and `resolvedTheme` are deliberately absent: neither switching
    // tabs nor switching theme may tear the session down. Both are handled by
    // the effects below, which touch the existing terminal instead.
  }, [workloadId, containerName, attempt, shellId, shellCwd]);

  // Recolour in place. Rebuilding the terminal for this would kill the shell
  // and its scrollback to change two colours.
  useEffect(() => {
    // ThemeProvider adds the class in its own effect, and a parent's effect
    // runs after its children's -- so reading the variables now would see the
    // theme that is going away. A frame later the class is on.
    const frame = requestAnimationFrame(() => {
      if (termRef.current) termRef.current.options.theme = readTerminalTheme();
    });
    return () => cancelAnimationFrame(frame);
  }, [resolvedTheme]);

  // A hidden host measures zero, so the fit taken while backgrounded is wrong.
  useEffect(() => {
    if (!active) return;
    const frame = requestAnimationFrame(() => {
      try {
        fitRef.current?.fit();
      } catch {
        // Still detached; the ResizeObserver will catch up.
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);

  const handleReconnect = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  const statusLabel =
    error ? 'Disconnected' : state === 'connecting' ? 'Connecting...' : state === 'connected' ? 'Connected' : 'Session ended';
  const isEnded = state === 'closed' || Boolean(error);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col" data-testid="sandbox-terminal">
      {/* A healthy connection says nothing. Only a broken one is worth a row,
          and it brings the way to recover with it. */}
      {isEnded ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2"
          data-testid="sandbox-terminal-status"
        >
          <div className="text-sm text-muted-foreground">
            {error ?? statusLabel}
            {exit ? ` (exit ${exit.code}: ${exit.reason})` : ''}
          </div>
          <Button variant="outline" size="sm" onClick={handleReconnect} data-testid="sandbox-terminal-reconnect">
            Reconnect
          </Button>
        </div>
      ) : null}
      <div
        className="min-h-0 w-full flex-1 overflow-hidden p-3"
        style={{ backgroundColor: 'var(--terminal-background)' }}
      >
        {/* Padding lives on the wrapper: FitAddon derives rows from this
            element's own height, so anything inset here costs a row. */}
        <div ref={hostRef} className="h-full w-full" data-testid="sandbox-terminal-host" />
      </div>
    </div>
  );
}
