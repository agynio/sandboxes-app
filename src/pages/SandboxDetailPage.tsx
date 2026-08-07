import { useEffect, useState } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router-dom';
import { Code, ConnectError } from '@connectrpc/connect';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { agentsClient } from '@/api/client';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SandboxTerminal } from '@/components/SandboxTerminal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useSetPageTitle } from '@/context/PageTitleContext';
import { useUserContext } from '@/context/UserContext';
import { SandboxStatus } from '@/gen/agynio/api/agents/v1/agents_pb';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useSandboxNotifications } from '@/hooks/useSandboxNotifications';
import { formatRemaining, parseDurationMs, remainingMs, toDate, useNow } from '@/lib/clocks';
import { EMPTY_PLACEHOLDER, truncate } from '@/lib/format';
import { sandboxKeys } from '@/lib/queryKeys';
import { canStopSandbox, formatSandboxStatus, sandboxStatusVariant } from '@/lib/sandbox';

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

  useDocumentTitle(sandbox?.name ? `Sandbox ${truncate(sandbox.name, 18)}` : 'Sandbox');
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
    <div className="flex flex-1 flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="link" asChild className="px-0">
            <NavLink to={`/organizations/${organizationId}/sandboxes`}>← Back</NavLink>
          </Button>
          <Badge variant={sandboxStatusVariant(sandbox.status)} data-testid="sandbox-status">
            {formatSandboxStatus(sandbox.status)}
          </Badge>
          <span className="text-sm text-muted-foreground" data-testid="sandbox-environment">
            {sandbox.environmentName || sandbox.environmentId || EMPTY_PLACEHOLDER}
          </span>
          <span className="text-sm text-muted-foreground">Idle timeout {sandbox.idleTimeout || EMPTY_PLACEHOLDER}</span>
          <span className="text-sm text-muted-foreground" data-testid="sandbox-expires">
            Expires in {expiresIn === null ? EMPTY_PLACEHOLDER : formatRemaining(expiresIn)}
          </span>
        </div>
        <div className="flex items-center gap-2">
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
            <Button variant="destructive" size="sm" onClick={() => setDeleteOpen(true)} data-testid="sandbox-delete">
              Delete
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-1 flex-col overflow-hidden rounded-lg border border-border">
        {canAttach ? (
          <SandboxTerminal workloadId={workloadId} />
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
