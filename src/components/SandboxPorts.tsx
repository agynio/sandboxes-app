import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, ChevronDown, ChevronUp, Copy, ExternalLink, Loader2, Plus, X } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Code, ConnectError } from '@connectrpc/connect';
import type { Exposure } from '@/gen/agynio/api/expose/v1/expose_pb';
import { exposeClient } from '@/api/client';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { elideAddress, exposureAddress, isPortExposed, parsePort, sharedHost, sortExposures } from '@/lib/ports';
import { sandboxKeys } from '@/lib/queryKeys';
import { cn } from '@/lib/utils';

/** Past this the chip stops listing and starts counting. */
const CHIP_PILL_LIMIT = 3;

/** How long a port pulses after an idempotent re-expose lands on it. */
const FLASH_MS = 1200;

type Editor =
  | { state: 'closed' }
  | { state: 'editing'; value: string; error?: string }
  | { state: 'submitting'; value: string }
  | { state: 'refused'; value: string };

/**
 * The sandbox's exposed ports, as a header chip with a popover behind it.
 *
 * A chip rather than a strip of its own: every port here shares one host, so
 * the whole set collapses to a few port numbers, and the terminal keeps the
 * vertical space a second strip would have taken.
 *
 * The list is not live. The Expose service publishes no notification events, so
 * a port exposed from inside the shell cannot surface as it happens — this
 * refetches on mount, after its own mutations, and whenever the workload
 * changes, which is what a restart looks like from here.
 */
export function SandboxPorts({ workloadId }: { workloadId: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editor, setEditor] = useState<Editor>({ state: 'closed' });
  const [copied, setCopied] = useState<number | null>(null);
  const [flashed, setFlashed] = useState<number | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const exposuresQuery = useQuery({
    queryKey: sandboxKeys.exposures(workloadId),
    queryFn: () => exposeClient.listExposures({ workloadId }),
    enabled: Boolean(workloadId),
    refetchOnWindowFocus: false,
  });

  const exposures = sortExposures(exposuresQuery.data?.exposures ?? []);
  const host = sharedHost(exposures);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: sandboxKeys.exposures(workloadId) });

  useEffect(() => {
    if (editor.state === 'editing') inputRef.current?.focus();
  }, [editor.state]);

  const flash = (port: number) => {
    setFlashed(port);
    window.setTimeout(() => setFlashed((current) => (current === port ? null : current)), FLASH_MS);
  };

  const addMutation = useMutation({
    mutationFn: (port: number) => exposeClient.addExposure({ workloadId, port }),
    onSuccess: async (_response, port) => {
      setEditor({ state: 'closed' });
      await invalidate();
      // The service is idempotent, so re-exposing an existing port is not an
      // error — the row is already there and the pulse says which one.
      flash(port);
    },
    onError: (error, port) => {
      if (error instanceof ConnectError && error.code === Code.PermissionDenied) {
        setEditor({ state: 'refused', value: String(port) });
        return;
      }
      setEditor({
        state: 'editing',
        value: String(port),
        error: error instanceof Error ? error.message : 'Could not expose that port.',
      });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (port: number) => exposeClient.removeExposure({ workloadId, port }),
    onSettled: async () => {
      await invalidate();
      setRemoving(null);
    },
  });

  const submit = (raw: string) => {
    const parsed = parsePort(raw);
    if (!parsed.ok) {
      setEditor({ state: 'editing', value: raw, error: parsed.reason });
      return;
    }
    if (isPortExposed(exposures, parsed.port)) {
      setEditor({ state: 'closed' });
      flash(parsed.port);
      return;
    }
    setEditor({ state: 'submitting', value: raw });
    addMutation.mutate(parsed.port);
  };

  const copy = async (port: number, address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(port);
      window.setTimeout(() => setCopied((current) => (current === port ? null : current)), 1500);
    } catch {
      // Nothing to say: the address is on screen and selectable.
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setEditor({ state: 'closed' });
      }}
    >
      <PopoverTrigger
        className="flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-muted data-[state=open]:bg-muted"
        data-testid="sandbox-ports-trigger"
      >
        <span className="text-xs uppercase tracking-wide text-muted-foreground">Ports</span>
        {exposures.length === 0 ? (
          <span className="text-sm text-muted-foreground">None</span>
        ) : (
          <>
            {exposures.slice(0, CHIP_PILL_LIMIT).map((exposure) => (
              <PortPill key={exposure.port} port={exposure.port} flashed={flashed === exposure.port} />
            ))}
            {exposures.length > CHIP_PILL_LIMIT ? (
              <span className="text-xs text-muted-foreground">+{exposures.length - CHIP_PILL_LIMIT}</span>
            ) : null}
          </>
        )}
        {open ? (
          <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        )}
      </PopoverTrigger>

      <PopoverContent align="start" className="w-[26rem] p-0" data-testid="sandbox-ports-popover">
        {exposuresQuery.isPending ? (
          <div className="px-3.5 py-3 text-sm text-muted-foreground">Loading…</div>
        ) : (
          <>
            {/* The host once, because every row below shares it. Absent when
                there is nothing exposed: it would be an address to nowhere. */}
            {exposures.length > 0 ? (
              <div className="flex items-center gap-2 border-b border-border px-3.5 py-2.5">
                <span className="truncate font-mono text-xs text-muted-foreground">{host}</span>
                <IconButton
                  className="ml-auto"
                  label="Copy host"
                  onClick={() => void copy(-1, host)}
                  icon={copied === -1 ? Check : Copy}
                />
              </div>
            ) : (
              <p className="px-3.5 py-3 text-sm leading-relaxed text-muted-foreground">
                Serve something on a port in this sandbox, then expose it to open it in a browser.
              </p>
            )}

            {exposures.map((exposure) => (
              <PortRow
                key={exposure.meta?.id ?? exposure.port}
                exposure={exposure}
                flashed={flashed === exposure.port}
                removing={removing === exposure.port}
                copied={copied === exposure.port}
                onCopy={(address) => void copy(exposure.port, address)}
                onRemove={() => {
                  setRemoving(exposure.port);
                  removeMutation.mutate(exposure.port);
                }}
              />
            ))}

            <GhostRow
              editor={editor}
              inputRef={inputRef}
              onOpen={() => setEditor({ state: 'editing', value: '' })}
              onChange={(value) => setEditor({ state: 'editing', value })}
              onCancel={() => setEditor({ state: 'closed' })}
              onSubmit={submit}
            />

            {exposures.length > 0 ? (
              <p className="flex gap-1.5 border-t border-border px-3.5 py-2 text-xs leading-relaxed text-muted-foreground">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Open from a device enrolled on the platform network. Anyone else on it can reach these too.
              </p>
            ) : null}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

function PortPill({ port, flashed }: { port: number; flashed: boolean }) {
  return (
    <span
      className={cn(
        'rounded-md px-1.5 py-0.5 font-mono text-xs transition-colors',
        flashed ? 'bg-primary text-primary-foreground' : 'bg-accent text-accent-foreground',
      )}
      data-testid={`sandbox-port-pill-${port}`}
    >
      :{port}
    </span>
  );
}

function IconButton({
  icon: Icon,
  label,
  onClick,
  className,
}: {
  icon: typeof Copy;
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn('rounded p-1 text-muted-foreground hover:text-foreground', className)}
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}

function PortRow({
  exposure,
  flashed,
  removing,
  copied,
  onCopy,
  onRemove,
}: {
  exposure: Exposure;
  flashed: boolean;
  removing: boolean;
  copied: boolean;
  onCopy: (address: string) => void;
  onRemove: () => void;
}) {
  const address = exposureAddress(exposure);
  return (
    <div
      className={cn(
        'group flex items-center gap-2.5 px-3.5 py-2 transition-colors hover:bg-muted',
        flashed && 'bg-accent',
        removing && 'opacity-50',
      )}
      data-testid={`sandbox-port-${exposure.port}`}
    >
      <a
        href={address}
        target="_blank"
        rel="noreferrer"
        className="flex min-w-0 flex-1 items-center gap-2.5"
      >
        <span className="w-12 shrink-0 font-mono text-sm text-primary">:{exposure.port}</span>
        <span className="truncate text-xs text-muted-foreground group-hover:underline">
          {elideAddress(address)}
        </span>
      </a>
      {removing ? (
        <span className="text-xs text-muted-foreground">Removing…</span>
      ) : (
        <>
          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
          {copied ? (
            <span className="text-xs text-muted-foreground">Copied</span>
          ) : (
            <IconButton icon={Copy} label={`Copy address for port ${exposure.port}`} onClick={() => onCopy(address)} />
          )}
          <IconButton icon={X} label={`Stop exposing port ${exposure.port}`} onClick={onRemove} />
        </>
      )}
    </div>
  );
}

/**
 * At rest a quiet row in the same rhythm as the ports above it; on click the
 * row itself becomes the field. Nothing boxy until someone is actually typing.
 */
function GhostRow({
  editor,
  inputRef,
  onOpen,
  onChange,
  onCancel,
  onSubmit,
}: {
  editor: Editor;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onOpen: () => void;
  onChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: (value: string) => void;
}) {
  if (editor.state === 'closed') {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-2 border-t border-border px-3.5 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        data-testid="sandbox-port-add"
      >
        <Plus className="h-4 w-4" />
        Expose a port
      </button>
    );
  }

  if (editor.state === 'refused') {
    return (
      <div className="flex items-center gap-2 border-t border-border px-3.5 py-2 text-sm text-destructive">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span className="flex-1">You can't expose ports on this sandbox</span>
        <button
          type="button"
          className="text-xs text-muted-foreground hover:text-foreground"
          onClick={() => onSubmit(editor.value)}
        >
          Retry
        </button>
      </div>
    );
  }

  const invalid = editor.state === 'editing' && Boolean(editor.error);
  return (
    <form
      className={cn('flex items-center gap-0.5 border-t border-border bg-muted px-3.5 py-2', invalid && 'bg-destructive/10')}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(editor.value);
      }}
    >
      <span className={cn('font-mono text-sm', invalid ? 'text-destructive' : 'text-primary')}>:</span>
      <input
        ref={inputRef}
        value={editor.value}
        disabled={editor.state === 'submitting'}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onCancel();
        }}
        onBlur={() => {
          if (editor.state === 'editing' && editor.value.trim() === '') onCancel();
        }}
        placeholder="3000"
        inputMode="numeric"
        aria-label="Port to expose"
        aria-invalid={invalid}
        className={cn(
          'w-16 bg-transparent font-mono text-sm outline-none placeholder:text-muted-foreground',
          invalid && 'text-destructive',
        )}
        data-testid="sandbox-port-input"
      />
      <span className={cn('ml-auto text-xs', invalid ? 'text-destructive' : 'text-muted-foreground')}>
        {editor.state === 'submitting' ? (
          <span className="flex items-center gap-1.5">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Exposing…
          </span>
        ) : (
          editor.error ?? 'Enter to expose · Esc to cancel'
        )}
      </span>
    </form>
  );
}
