import { useNavigate, useParams } from 'react-router-dom';
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu';
import { useOrganizationContext } from '@/context/OrganizationContext';

/**
 * Organization items, rendered inside the user menu as in the Console. Every
 * route here is organization-scoped, so selecting one lands on its sandbox
 * list rather than trying to carry the current path across.
 */
export function OrganizationMenuItems() {
  const { organizations, rememberOrganization } = useOrganizationContext();
  const { orgId } = useParams();
  const navigate = useNavigate();

  const handleSelect = (organizationId: string) => {
    rememberOrganization(organizationId);
    navigate(`/organizations/${organizationId}/sandboxes`);
  };

  return (
    <>
      <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Organization</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={orgId ?? ''} onValueChange={handleSelect} data-testid="org-switcher">
        {organizations.length === 0 ? <DropdownMenuItem disabled>No organizations</DropdownMenuItem> : null}
        {organizations.map((organization) => (
          <DropdownMenuRadioItem
            key={organization.id}
            value={organization.id}
            className="data-[state=checked]:font-medium"
            data-testid={`org-item-${organization.id}`}
          >
            <span className="truncate" title={organization.name}>
              {organization.name}
            </span>
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  );
}
