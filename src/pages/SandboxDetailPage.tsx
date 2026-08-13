import { useEffect, useState } from 'react';
import { MoreVertical } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { Code, ConnectError } from '@connectrpc/connect';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { agentsClient } from '@/api/client';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SandboxPorts } from '@/components/SandboxPorts';
import { SandboxTerminalTabs } from '@/components/SandboxTerminalTabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useSetPageTitle } from '@/context/PageTitleContext';
import { useUserContext } from '@/context/UserContext';
import { SandboxStatus } from '@/gen/agynio/api/agents/v1/agents_pb';
import { useSandboxNotifications } from '@/hooks/useSandboxNotifications';
import { formatRemaining, parseDurationMs, remainingMs, toDate, useNow } from '@/lib/clocks';
import { EMPTY_PLACEHOLDER } from '@/lib/format';
import { sandboxKeys } from '@/lib/queryKeys';
import { canStopSandbox, formatSandboxStatus, sandboxStatusVariant } from '@/lib/sandbox';

/** A labelled value in the detail strip. */
function Fact({ label, value, testId }: { label: string; value?: string; testId?: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-xs uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="text-sm text-foreground" data-testid={testId}>
        {value || EMPTY_PLACEHOLDER}
      </span>
    </div>
  );
}

export function SandboxDetailPage() {
  const { orgId, sandboxId: sandboxIdParam } = useParams();
  const organizationId = orgId ?? '';
  const sandboxId = sandboxIdParam ?? '';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { identityId } = useUserContext();
  const setPageTitle = useSetPageTitle();
  const [stopOpen, setStopOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const now = useNow();

  const sandboxQuery = useQuery({
    queryKey: sandboxKeys.detail(sandboxId),
    queryFn: () => agentsClient.getSandbox({ ref: { case: 'id', value: sandboxId } }),
    enabled: Boolean(sandboxId),
    refetchOnWindowFocus: false,
    // Notifications carry the transition, but a sandbox that is starting has no
    // workload to attach to yet and the terminal is waiting on exactly that.
    refetchInterval: (query) =>
      query.state.data?.sandbox?.status === SandboxStatus.STARTING ? 3_000 : false,
  });

  const sandbox = sandboxQuery.data?.sandbox ?? null;
  const isOwner = Boolean(identityId) && sandbox?.ownerId === identityId;

  useEffect(() => {
    setPageTitle(sandbox?.name ?? '');
    return () => setPageTitle('');
  }, [sandbox?.name, setPageTitle]);

  useSandboxNotifications({
    identityId,
    sharedSandboxIds: sandboxId ? [sandboxId] : [],
    organizationId,
  });

  const isNotFound = sandboxQuery.error instanceof ConnectError && sandboxQuery.error.code === Code.NotFound;
  const workloadId = sandbox?.workloadId ?? '';
  const canAttach = sandbox?.status === SandboxStatus.RUNNING && Boolean(workloadId);
  const expiresIn = remainingMs(toDate(sandbox?.meta?.createdAt), parseDurationMs(sandbox?.ttl), now);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: sandboxKeys.detail(sandboxId) });
    void queryClient.invalidateQueries({ queryKey: sandboxKeys.list(organizationId) });
  };

  const startMutation = useMutation({
    mutationFn: () => agentsClient.ensureSandboxRunning({ id: sandboxId }),
    onSuccess: () => {
      toast.success('Sandbox starting.');
      invalidate();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to start sandbox.'),
  });

  const stopMutation = useMutation({
    mutationFn: () => agentsClient.stopSandbox({ id: sandboxId }),
    onSuccess: () => {
      toast.success('Sandbox stopped.');
      invalidate();
      setStopOpen(false);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to stop sandbox.'),
  });

  const deleteMutation = useMutation({
    mutationFn: () => agentsClient.deleteSandbox({ id: sandboxId }),
    onSuccess: () => {
      toast.success('Sandbox deleted.');
      void queryClient.invalidateQueries({ queryKey: sandboxKeys.list(organizationId) });
      navigate(`/organizations/${organizationId}/sandboxes`);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to delete sandbox.'),
  });

  if (sandboxQuery.isPending) {
    return <div className="p-6 text-sm text-muted-foreground">Loading sandbox...</div>;
  }
  if (isNotFound || !sandbox) {
    return <div className="p-6 text-sm text-muted-foreground">Sandbox not found.</div>;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* One quiet strip of facts, each labelled — an unlabelled value in a row
          of them reads as noise, which is what "test" was doing here. */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-border px-6 py-3">
        <Badge variant={sandboxStatusVariant(sandbox.status)} data-testid="sandbox-status">
          {formatSandboxStatus(sandbox.status)}
        </Badge>
        <Fact label="Environment" value={sandbox.environmentName || sandbox.environmentId} testId="sandbox-environment" />
        <Fact label="Idle timeout" value={sandbox.idleTimeout} />
        <Fact
          label="Expires in"
          value={expiresIn === null ? '' : formatRemaining(expiresIn)}
          testId="sandbox-expires"
        />
        {/* Ports sit among the facts rather than in a strip of their own:
            every port here shares one host, so the set collapses to a few port
            numbers and the terminal keeps the space a second strip would take.
            Only while there is a workload -- exposures belong to it. */}
        {canAttach ? <SandboxPorts workloadId={workloadId} /> : null}
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!canStopSandbox(sandbox.status) || stopMutation.isPending}
            onClick={() => setStopOpen(true)}
            data-testid="sandbox-stop"
          >
            Stop
          </Button>
          {isOwner ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Manage sandbox">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              {/* Destructive actions sit behind a menu rather than under the
                  cursor, as they do on the cards. */}
              <DropdownMenuContent align="end">
                <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)} data-testid="sandbox-delete">
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {canAttach ? (
          <SandboxTerminalTabs workloadId={workloadId} sandboxId={sandboxId} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center">
            <div className="text-sm text-muted-foreground" data-testid="terminal-unavailable">
              {sandbox.status === SandboxStatus.STARTING
                ? 'Sandbox is starting. The terminal attaches once it is running.'
                : 'Sandbox is not running.'}
            </div>
            {sandbox.status !== SandboxStatus.STARTING && sandbox.status !== SandboxStatus.TERMINATED ? (
              <Button
                disabled={startMutation.isPending}
                onClick={() => startMutation.mutate()}
                data-testid="sandbox-start"
              >
                {startMutation.isPending ? 'Starting...' : 'Start sandbox'}
              </Button>
            ) : null}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={stopOpen}
        onOpenChange={setStopOpen}
        title="Stop sandbox"
        description="This shuts down the running workload. Anything outside a persistent volume is discarded."
        confirmLabel="Stop sandbox"
        onConfirm={() => stopMutation.mutate()}
        isPending={stopMutation.isPending}
      />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete sandbox"
        description="This permanently removes the sandbox and its disks."
        confirmLabel="Delete sandbox"
        variant="danger"
        onConfirm={() => deleteMutation.mutate()}
        isPending={deleteMutation.isPending}
      />
    </div>
  );
}
