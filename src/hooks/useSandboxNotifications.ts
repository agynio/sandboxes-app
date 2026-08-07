import { useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { notificationsStream } from '@/lib/notificationsStream';
import { sandboxKeys } from '@/lib/queryKeys';

const SANDBOX_UPDATED = 'sandbox.updated';

type UseSandboxNotificationsOptions = {
  /** Own sandboxes arrive on the owner room; shared ones need a room each. */
  identityId: string | null | undefined;
  sharedSandboxIds?: string[];
  organizationId: string;
};

/**
 * Subscribes to every room that can carry a sandbox this caller may see, and
 * refetches on each event rather than applying its payload — the event says
 * what changed, the Agents service says what it changed to.
 */
export function useSandboxNotifications({
  identityId,
  sharedSandboxIds = [],
  organizationId,
}: UseSandboxNotificationsOptions): void {
  const queryClient = useQueryClient();
  const organizationIdRef = useRef(organizationId);
  organizationIdRef.current = organizationId;

  const rooms = useMemo(() => {
    const normalizedIdentityId = identityId?.trim();
    if (!normalizedIdentityId) return [];
    const shared = Array.from(new Set(sharedSandboxIds.map((id) => id.trim()).filter(Boolean)))
      .sort()
      .map((id) => `sandbox:${id}`);
    return [`sandbox_owner:${normalizedIdentityId}`, ...shared];
  }, [identityId, sharedSandboxIds]);

  const roomsKey = rooms.join('|');

  useEffect(() => {
    notificationsStream.setRooms(rooms);
    // rooms is rebuilt each render; roomsKey is what actually changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomsKey]);

  useEffect(() => {
    if (rooms.length === 0) return;

    const invalidate = (sandboxId?: string) => {
      void queryClient.invalidateQueries({ queryKey: sandboxKeys.list(organizationIdRef.current) });
      if (sandboxId) {
        void queryClient.invalidateQueries({ queryKey: sandboxKeys.detail(sandboxId) });
      }
    };

    const offEnvelope = notificationsStream.onEnvelope((envelope) => {
      if (envelope.event !== SANDBOX_UPDATED) return;
      const sandboxId = envelope.payload?.sandbox_id;
      invalidate(typeof sandboxId === 'string' ? sandboxId : undefined);
    });

    // Whatever was published while the stream was down is only recoverable by
    // rereading; the payloads are gone.
    const offReconnect = notificationsStream.onReconnect(() => invalidate());

    return () => {
      offEnvelope();
      offReconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, roomsKey]);
}
