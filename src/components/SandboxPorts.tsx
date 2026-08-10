import { useState } from 'react';
import { Check, Copy, ExternalLink, Info, X } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { exposeClient } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { exposureAddress, parsePort, sortExposures } from '@/lib/ports';
import { sandboxKeys } from '@/lib/queryKeys';

/**
 * What this sandbox is serving, and the control to serve something else.
 *
 * The list is not live. The Expose service publishes no notification events, so
 * a port exposed from inside the shell cannot surface as it happens — this
 * refetches on mount, after its own mutations, and whenever the workload
 * changes (which is what a restart looks like from here).
 */
export function SandboxPorts({ workloadId }: { workloadId: string }) {
  const queryClient = useQueryClient();
  const [portValue, setPortValue] = useState('');
  const [copied, setCopied] = useState<number | null>(null);

  const exposuresQuery = useQuery({
    queryKey: sandboxKeys.exposures(workloadId),
    queryFn: () => exposeClient.listExposures({ workloadId }),
    enabled: Boolean(workloadId),
    refetchOnWindowFocus: false,
  });

  const exposures = sortExposures(exposuresQuery.data?.exposures ?? []);

  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: sandboxKeys.exposures(workloadId) });

  const addMutation = useMutation({
    mutationFn: (port: number) => exposeClient.addExposure({ workloadId, port }),
    onSuccess: () => {
      setPortValue('');
      invalidate();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to expose port.'),
  });

  const removeMutation = useMutation({
    mutationFn: (port: number) => exposeClient.removeExposure({ workloadId, port }),
    onSuccess: invalidate,
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to remove port.'),
  });

  const submit = () => {
    const parsed = parsePort(portValue);
    if (!parsed.ok) {
      toast.error(parsed.reason);
      return;
    }
    // Exposing a port that is already exposed returns the existing record, so
    // there is nothing to guard against here — the list simply does not grow.
    addMutation.mutate(parsed.port);
  };

  const copy = async (port: number, address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(port);
      window.setTimeout(() => setCopied((current) => (current === port ? null : current)), 1500);
    } catch {
      toast.error('Could not copy the address.');
    }
  };

  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-6 py-2"
      data-testid="sandbox-ports"
    >
      <span className="text-xs uppercase tracking-wide text-muted-foreground">Ports</span>

      {exposuresQuery.isPending ? (
        <span className="text-sm text-muted-foreground">Loading…</span>
      ) : exposures.length === 0 ? (
        <span className="text-sm text-muted-foreground" data-testid="sandbox-ports-empty">
          Nothing exposed.
        </span>
      ) : (
        exposures.map((exposure) => {
          const address = exposureAddress(exposure);
          return (
            <span
              key={exposure.meta?.id ?? exposure.port}
              className="flex items-center gap-1 rounded-md border border-border bg-muted/40 py-0.5 pl-2 pr-0.5 text-sm"
              data-testid={`sandbox-port-${exposure.port}`}
            >
              <span className="font-mono text-xs text-muted-foreground">{exposure.port}</span>
              <a
                href={address}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 whitespace-nowrap text-foreground underline-offset-2 hover:underline"
              >
                {address}
                <ExternalLink className="h-3 w-3" />
              </a>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                aria-label={`Copy address for port ${exposure.port}`}
                onClick={() => void copy(exposure.port, address)}
              >
                {copied === exposure.port ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                aria-label={`Stop exposing port ${exposure.port}`}
                disabled={removeMutation.isPending}
                onClick={() => removeMutation.mutate(exposure.port)}
                data-testid={`sandbox-port-remove-${exposure.port}`}
              >
                <X className="h-3 w-3" />
              </Button>
            </span>
          );
        })
      )}

      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Input
          value={portValue}
          onChange={(event) => setPortValue(event.target.value)}
          placeholder="Port"
          inputMode="numeric"
          aria-label="Port to expose"
          className="h-7 w-20"
          data-testid="sandbox-port-input"
        />
        <Button
          type="submit"
          variant="outline"
          size="sm"
          className="h-7"
          disabled={addMutation.isPending}
          data-testid="sandbox-port-expose"
        >
          {addMutation.isPending ? 'Exposing…' : 'Expose'}
        </Button>
      </form>

      {/* Two things nothing on this page would otherwise tell you: the address
          resolves only on the private network, and it is not a secret. Said
          where ports are exposed rather than in a help page. */}
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <Info className="h-3 w-3 shrink-0" />
        {exposures.length > 0
          ? 'Reachable from an enrolled device with a running Ziti tunnel — and by anyone else on the platform network.'
          : 'Exposed ports are reachable from enrolled devices on the platform network.'}
      </span>
    </div>
  );
}
