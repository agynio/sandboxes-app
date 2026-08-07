import { AlertTriangle, MoreVertical } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { Sandbox } from '@/gen/agynio/api/agents/v1/agents_pb';
import { SandboxStatus } from '@/gen/agynio/api/agents/v1/agents_pb';
import { formatRemaining, parseDurationMs, remainingMs, toDate, useNow } from '@/lib/clocks';
import { canStopSandbox, formatSandboxStatus, sandboxStatusVariant } from '@/lib/sandbox';
import { EMPTY_PLACEHOLDER } from '@/lib/format';

type SandboxCardProps = {
  sandbox: Sandbox;
  organizationId: string;
  /** Owner-only actions are hidden rather than disabled on a shared card. */
  isOwner: boolean;
  ownerLabel?: string;
  hasPersistentVolume: boolean | null;
  onStart: () => void;
  onStop: () => void;
  onShare: () => void;
  onDelete: () => void;
  isStarting: boolean;
};

function Clock({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-sm text-foreground">{value}</div>
    </div>
  );
}

export function SandboxCard({
  sandbox,
  organizationId,
  isOwner,
  ownerLabel,
  hasPersistentVolume,
  onStart,
  onStop,
  onShare,
  onDelete,
  isStarting,
}: SandboxCardProps) {
  const sandboxId = sandbox.meta?.id ?? '';
  const isRunning = sandbox.status === SandboxStatus.RUNNING;
  const now = useNow();

  const expiresIn = remainingMs(toDate(sandbox.meta?.createdAt), parseDurationMs(sandbox.ttl), now);
  const detailHref = `/organizations/${organizationId}/sandboxes/${sandboxId}`;

  return (
    <Card className="flex flex-col" data-testid={`sandbox-card-${sandboxId}`}>
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <NavLink
              to={detailHref}
              className="block truncate text-sm font-medium text-foreground hover:underline"
              data-testid="sandbox-card-name"
            >
              {sandbox.name || sandboxId}
            </NavLink>
            <div className="mt-1 truncate text-xs text-muted-foreground" data-testid="sandbox-card-environment">
              {sandbox.environmentName || sandbox.environmentId || EMPTY_PLACEHOLDER}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Badge variant={sandboxStatusVariant(sandbox.status)} data-testid="sandbox-card-status">
              {formatSandboxStatus(sandbox.status)}
            </Badge>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Manage sandbox">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={!canStopSandbox(sandbox.status)} onSelect={onStop}>
                  Stop
                </DropdownMenuItem>
                {isOwner ? <DropdownMenuItem onSelect={onShare}>Share</DropdownMenuItem> : null}
                {isOwner ? (
                  <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                    Delete
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {/* The idle clock needs the workload's last activity, which a plain
              member cannot read; the bound itself is shown instead. */}
          <Clock label="Idle timeout" value={sandbox.idleTimeout || EMPTY_PLACEHOLDER} />
          <Clock
            label="Expires in"
            value={expiresIn === null ? EMPTY_PLACEHOLDER : formatRemaining(expiresIn)}
          />
        </div>

        {ownerLabel ? (
          <div className="text-xs text-muted-foreground" data-testid="sandbox-card-owner">
            Owned by {ownerLabel}
          </div>
        ) : null}

        {hasPersistentVolume === false ? (
          <div
            className="flex items-start gap-2 rounded-md bg-muted p-2 text-xs text-muted-foreground"
            data-testid="sandbox-card-storage-warning"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>Nothing in this sandbox survives a stop — its environment declares no persistent volume.</span>
          </div>
        ) : null}

        <div className="mt-auto">
          {isRunning ? (
            <Button asChild className="w-full" data-testid="sandbox-card-connect">
              <NavLink to={detailHref}>Connect</NavLink>
            </Button>
          ) : (
            <Button
              className="w-full"
              disabled={isStarting || sandbox.status === SandboxStatus.STARTING}
              onClick={onStart}
              data-testid="sandbox-card-start"
            >
              {sandbox.status === SandboxStatus.STARTING || isStarting ? 'Starting...' : 'Start'}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
