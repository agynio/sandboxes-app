/* eslint-disable react-refresh/only-export-components */
import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { organizationsClient } from '@/api/client';
import type { Organization } from '@/gen/agynio/api/organizations/v1/organizations_pb';
import { organizationKeys } from '@/lib/queryKeys';

const LAST_ORGANIZATION_KEY = 'sandboxes.lastOrganizationId';

type OrganizationContextValue = {
  organizations: Organization[];
  status: 'loading' | 'ready' | 'error';
  error: Error | null;
  /** Remembered so a return visit lands where the last one left off. */
  lastOrganizationId: string | null;
  rememberOrganization: (organizationId: string) => void;
};

const OrganizationContext = createContext<OrganizationContextValue | null>(null);

function readLastOrganizationId(): string | null {
  try {
    return window.localStorage.getItem(LAST_ORGANIZATION_KEY);
  } catch {
    return null;
  }
}

export function OrganizationProvider({ children }: { children: ReactNode }) {
  const organizationsQuery = useQuery({
    queryKey: organizationKeys.memberships,
    // The Gateway resolves identity_id from the caller, so the empty id here is
    // not a lookup for someone else.
    queryFn: () => organizationsClient.listAccessibleOrganizations({ identityId: '' }),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const rememberOrganization = useCallback((organizationId: string) => {
    try {
      window.localStorage.setItem(LAST_ORGANIZATION_KEY, organizationId);
    } catch {
      // Private browsing and storage-disabled profiles still get a working app,
      // they just always land on the picker.
    }
  }, []);

  const organizations = useMemo(
    () => [...(organizationsQuery.data?.organizations ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [organizationsQuery.data],
  );

  const value: OrganizationContextValue = {
    organizations,
    status: organizationsQuery.isPending ? 'loading' : organizationsQuery.isError ? 'error' : 'ready',
    error: organizationsQuery.error,
    lastOrganizationId: readLastOrganizationId(),
    rememberOrganization,
  };

  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}

export function useOrganizationContext() {
  const ctx = useContext(OrganizationContext);
  if (!ctx) {
    throw new Error('useOrganizationContext must be used within OrganizationProvider');
  }
  return ctx;
}
