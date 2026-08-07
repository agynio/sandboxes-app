import { Navigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { useOrganizationContext } from '@/context/OrganizationContext';

/**
 * Resolves `/` to an organization: the last one used, the only one, or a
 * picker. A member usually belongs to exactly one and never sees this.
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

  const remembered = organizations.find((organization) => organization.id === lastOrganizationId);
  const only = organizations.length === 1 ? organizations[0] : null;
  const target = remembered ?? only;
  if (target?.id) {
    return <Navigate to={`/organizations/${target.id}/sandboxes`} replace />;
  }

  return (
    <div className="mx-auto w-full max-w-2xl p-6">
      <h1 className="text-lg font-semibold text-foreground">Choose an organization</h1>
      <div className="mt-4 grid gap-2">
        {organizations.map((organization) => (
          <Card key={organization.id} className="transition-colors hover:bg-muted">
            <CardContent className="p-0">
              <a
                href={`/organizations/${organization.id}/sandboxes`}
                className="block px-4 py-3 text-sm font-medium text-foreground"
                data-testid={`organization-${organization.id}`}
              >
                {organization.name}
              </a>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
