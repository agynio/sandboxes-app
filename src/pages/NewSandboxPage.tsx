import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { NavLink, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { agentsClient } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useSetPageTitle } from '@/context/PageTitleContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { EMPTY_PLACEHOLDER } from '@/lib/format';
import { MAX_PAGE_SIZE } from '@/lib/pagination';
import { environmentKeys, sandboxKeys } from '@/lib/queryKeys';

export function NewSandboxPage() {
  const { orgId } = useParams();
  const organizationId = orgId ?? '';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setPageTitle = useSetPageTitle();
  const [environmentId, setEnvironmentId] = useState('');
  const [name, setName] = useState('');
  const [idleTimeout, setIdleTimeout] = useState('');

  useDocumentTitle('New sandbox');
  useEffect(() => {
    setPageTitle('New sandbox');
    return () => setPageTitle('');
  }, [setPageTitle]);

  const environmentsQuery = useQuery({
    queryKey: environmentKeys.list(organizationId),
    queryFn: () => agentsClient.listEnvironments({ organizationId, pageSize: MAX_PAGE_SIZE, pageToken: '' }),
    enabled: Boolean(organizationId),
    refetchOnWindowFocus: false,
  });

  // Offering an environment CreateSandbox would reject teaches the wrong thing
  // about who may do what, so the picker filters on can_use.
  const environments = useMemo(
    () => environmentsQuery.data?.environments ?? [],
    [environmentsQuery.data],
  );

  // An organization with exactly one usable environment preselects it.
  useEffect(() => {
    if (!environmentId && environments.length === 1) {
      setEnvironmentId(environments[0].meta?.id ?? '');
    }
  }, [environments, environmentId]);

  const selected = environments.find((environment) => environment.meta?.id === environmentId) ?? null;

  const volumesQuery = useQuery({
    queryKey: environmentKeys.volumes(environmentId),
    queryFn: () => agentsClient.listVolumes({ environmentId, pageSize: MAX_PAGE_SIZE, pageToken: '' }),
    enabled: Boolean(environmentId),
    refetchOnWindowFocus: false,
  });

  const volumes = volumesQuery.data?.volumes ?? [];
  const hasPersistentVolume = volumesQuery.isPending ? null : volumes.some((volume) => volume.persistent);

  const createMutation = useMutation({
    mutationFn: () =>
      agentsClient.createSandbox({
        organizationId,
        environmentId,
        name: name.trim() || undefined,
        idleTimeout: idleTimeout.trim() || undefined,
      }),
    onSuccess: (response) => {
      const sandboxId = response.sandbox?.meta?.id;
      toast.success('Sandbox created.');
      void queryClient.invalidateQueries({ queryKey: sandboxKeys.list(organizationId) });
      navigate(
        sandboxId
          ? `/organizations/${organizationId}/sandboxes/${sandboxId}`
          : `/organizations/${organizationId}/sandboxes`,
      );
    },
    // The server names its own ceiling when an idle timeout is too high; a
    // rewritten message would drop the number the engineer needs.
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to create sandbox.'),
  });

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 p-6">
      <div>
        <Button variant="link" asChild className="px-0">
          <NavLink to={`/organizations/${organizationId}/sandboxes`}>← Back to sandboxes</NavLink>
        </Button>
        <h1 className="text-lg font-semibold text-foreground">New sandbox</h1>
      </div>

      <Card>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="environment">Environment</Label>
            <Select value={environmentId} onValueChange={setEnvironmentId}>
              <SelectTrigger id="environment" data-testid="environment-picker">
                <SelectValue placeholder="Select an environment" />
              </SelectTrigger>
              <SelectContent>
                {environments.map((environment) => (
                  <SelectItem key={environment.meta?.id} value={environment.meta?.id ?? ''}>
                    {environment.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!environmentsQuery.isPending && environments.length === 0 ? (
              <p className="text-xs text-muted-foreground" data-testid="no-environments">
                No environment in this organization is available to you.
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Generated when left empty"
              data-testid="sandbox-name"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="idle-timeout">Idle timeout</Label>
            <Input
              id="idle-timeout"
              value={idleTimeout}
              onChange={(event) => setIdleTimeout(event.target.value)}
              placeholder="Organization default"
              data-testid="sandbox-idle-timeout"
            />
            <p className="text-xs text-muted-foreground">
              How long the sandbox stays up with nothing attached, for example <code>2h</code>.
            </p>
          </div>
        </CardContent>
      </Card>

      {selected ? (
        <Card data-testid="environment-preview">
          <CardContent className="space-y-4">
            <div>
              <h2 className="text-sm font-medium text-foreground">What this sandbox will contain</h2>
              <p className="text-xs text-muted-foreground">Everything below comes from the environment.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="text-xs uppercase tracking-wide text-muted-foreground">Workspace image</div>
                <div className="text-sm text-foreground">
                  {selected.workspaceImageTag || selected.image || EMPTY_PLACEHOLDER}
                </div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide text-muted-foreground">Flavor</div>
                <div className="text-sm text-foreground">{selected.flavor || EMPTY_PLACEHOLDER}</div>
              </div>
            </div>
            <div>
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Volumes</div>
              {volumes.length === 0 ? (
                <div className="text-sm text-muted-foreground">None</div>
              ) : (
                <ul className="mt-1 space-y-1">
                  {volumes.map((volume) => (
                    <li key={volume.meta?.id} className="text-sm text-foreground">
                      <span className="font-mono text-xs">{volume.mountPath}</span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {volume.persistent ? 'persistent' : 'ephemeral'}
                        {volume.size ? ` · ${volume.size}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {hasPersistentVolume === false ? (
              <div
                className="flex items-start gap-2 rounded-md bg-muted p-3 text-xs text-muted-foreground"
                data-testid="storage-warning"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  This environment declares no persistent volume. Everything written in the sandbox is lost when it
                  stops — and it stops on its own once idle.
                </span>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button variant="outline" asChild>
          <NavLink to={`/organizations/${organizationId}/sandboxes`}>Cancel</NavLink>
        </Button>
        <Button
          disabled={!environmentId || createMutation.isPending}
          onClick={() => createMutation.mutate()}
          data-testid="create-sandbox"
        >
          {createMutation.isPending ? 'Creating...' : 'Create sandbox'}
        </Button>
      </div>
    </div>
  );
}
