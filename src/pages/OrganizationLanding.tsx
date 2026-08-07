import { Navigate } from 'react-router-dom';

import { useOrganizationContext } from '@/context/OrganizationContext';

/**
 * Resolves `/` to an organization and redirects. There is no picker: the
 * switcher lives in the user menu, so landing somewhere is always better than
 * asking, and the choice is one click to change.
 */
export function OrganizationLanding() {
  const { organizations, status, lastOrganizationId } = useOrganizationContext();

  if (status === 'loading') {
    return <div className="p-6 text-sm text-muted-foreground">Loading organizations...</div>;
  }
  if (status === 'error') {
    return <div className="p-6 text-sm text-muted-foreground">Failed to load organizations.</div>;
  }
  if (organizations.length === 0) {
    return (
      <div className="p-6 text-sm text-muted-foreground" data-testid="no-organizations">
        You are not a member of any organization yet.
      </div>
    );
  }

  // Sorted by name, so falling through to the first is stable rather than
  // whatever the server happened to return first.
  const remembered = organizations.find((organization) => organization.id === lastOrganizationId);
  const target = remembered ?? organizations[0];

  return <Navigate to={`/organizations/${target.id}/sandboxes`} replace />;
}
