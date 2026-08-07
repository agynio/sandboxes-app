import { useEffect, useMemo, useState } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { agentsClient } from '@/api/client';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SandboxCard } from '@/components/SandboxCard';
import { Button } from '@/components/ui/button';
import { useOrganizationContext } from '@/context/OrganizationContext';
import { useUserContext } from '@/context/UserContext';
import { useSetPageTitle } from '@/context/PageTitleContext';
import type { Sandbox } from '@/gen/agynio/api/agents/v1/agents_pb';
import { SandboxStatus } from '@/gen/agynio/api/agents/v1/agents_pb';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useSandboxNotifications } from '@/hooks/useSandboxNotifications';
import { MAX_PAGE_SIZE } from '@/lib/pagination';
import { sandboxKeys } from '@/lib/queryKeys';

export function SandboxesPage() {
  const { orgId } = useParams();
  const organizationId = orgId ?? '';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { identityId } = useUserContext();
  const { rememberOrganization } = useOrganizationContext();
  const setPageTitle = useSetPageTitle();
  const [stopTarget, setStopTarget] = useState<Sandbox | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Sandbox | null>(null);

  useDocumentTitle('Sandboxes');
  useEffect(() => setPageTitle(''), [setPageTitle]);
  useEffect(() => {
    if (organizationId) rememberOrganization(organizationId);
  }, [organizationId, rememberOrganization]);

  const sandboxesQuery = useQuery({
    queryKey: sandboxKeys.list(organizationId),
    queryFn: () => agentsClient.listSandboxes({ organizationId, pageSize: MAX_PAGE_SIZE, pageToken: '' }),
    enabled: Boolean(organizationId),
    refetchOnWindowFocus: false,
  });

  const sandboxes = useMemo(
    () => (sandboxesQuery.data?.sandboxes ?? []).filter((sandbox) => sandbox.status !== SandboxStatus.TERMINATED),
    [sandboxesQuery.data],
  );

  // Until Sandbox carries a per-caller scope, ownership is the split.
  const owned = useMemo(
    () => sandboxes.filter((sandbox) => !identityId || sandbox.ownerId === identityId),
    [sandboxes, identityId],
  );
  const shared = useMemo(
    () => sandboxes.filter((sandbox) => Boolean(identityId) && sandbox.ownerId !== identityId),
    [sandboxes, identityId],
  );

  const sharedSandboxIds = useMemo(() => shared.map((sandbox) => sandbox.meta?.id ?? ''), [shared]);
  useSandboxNotifications({ identityId, sharedSandboxIds, organizationId });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: sandboxKeys.list(organizationId) });
  };

  const startMutation = useMutation({
    mutationFn: (sandboxId: string) => agentsClient.ensureSandboxRunning({ id: sandboxId }),
    onSuccess: () => {
      toast.success('Sandbox starting.');
      invalidate();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to start sandbox.'),
  });

  const stopMutation = useMutation({
    mutationFn: (sandboxId: string) => agentsClient.stopSandbox({ id: sandboxId }),
    onSuccess: () => {
      toast.success('Sandbox stopped.');
      invalidate();
      setStopTarget(null);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to stop sandbox.'),
  });

  const deleteMutation = useMutation({
    mutationFn: (sandboxId: string) => agentsClient.deleteSandbox({ id: sandboxId }),
    onSuccess: () => {
      toast.success('Sandbox deleted.');
      invalidate();
      setDeleteTarget(null);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to delete sandbox.'),
  });

  const renderGroup = (title: string, items: Sandbox[], testId: string) => (
    <section className="space-y-3" data-testid={testId}>
      <h2 className="text-sm font-medium text-foreground">{title}</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((sandbox) => (
          <SandboxCard
            key={sandbox.meta?.id}
            sandbox={sandbox}
            organizationId={organizationId}
            isOwner={!identityId || sandbox.ownerId === identityId}
            ownerLabel={identityId && sandbox.ownerId !== identityId ? sandbox.ownerId : undefined}
            hasPersistentVolume={null}
            isStarting={startMutation.isPending && startMutation.variables === sandbox.meta?.id}
            onStart={() => startMutation.mutate(sandbox.meta?.id ?? '')}
            onStop={() => setStopTarget(sandbox)}
            onShare={() => navigate(`/organizations/${organizationId}/sandboxes/${sandbox.meta?.id}`)}
            onDelete={() => setDeleteTarget(sandbox)}
          />
        ))}
      </div>
    </section>
  );

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 p-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold text-foreground">Sandboxes</h1>
        <Button asChild data-testid="new-sandbox">
          <NavLink to={`/organizations/${organizationId}/sandboxes/new`}>New sandbox</NavLink>
        </Button>
      </div>

      {sandboxesQuery.isPending ? <div className="text-sm text-muted-foreground">Loading sandboxes...</div> : null}
      {sandboxesQuery.isError ? <div className="text-sm text-muted-foreground">Failed to load sandboxes.</div> : null}

      {!sandboxesQuery.isPending && sandboxes.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center" data-testid="sandboxes-empty">
          <div className="text-sm font-medium text-foreground">No sandboxes yet</div>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            A sandbox is your environment without the agent loop — a shell in the same runtime your agents get.
          </p>
          <Button asChild className="mt-4">
            <NavLink to={`/organizations/${organizationId}/sandboxes/new`}>New sandbox</NavLink>
          </Button>
        </div>
      ) : null}

      {owned.length > 0 ? renderGroup('Your sandboxes', owned, 'sandboxes-owned') : null}
      {shared.length > 0 ? renderGroup('Shared with you', shared, 'sandboxes-shared') : null}

      <ConfirmDialog
        open={Boolean(stopTarget)}
        onOpenChange={(open) => !open && setStopTarget(null)}
        title="Stop sandbox"
        description="This shuts down the running workload. Anything outside a persistent volume is discarded."
        confirmLabel="Stop sandbox"
        onConfirm={() => stopTarget?.meta?.id && stopMutation.mutate(stopTarget.meta.id)}
        isPending={stopMutation.isPending}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete sandbox"
        description="This permanently removes the sandbox and its disks."
        confirmLabel="Delete sandbox"
        variant="danger"
        onConfirm={() => deleteTarget?.meta?.id && deleteMutation.mutate(deleteTarget.meta.id)}
        isPending={deleteMutation.isPending}
      />
    </div>
  );
}
