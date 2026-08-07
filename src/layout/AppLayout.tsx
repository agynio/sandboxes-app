import { ChevronRight } from 'lucide-react';
import { NavLink, Outlet, useParams } from 'react-router-dom';
import { ProductSwitcher } from '@/components/ProductSwitcher';
import { ThemeMenuItems } from '@/components/ThemeMenuItems';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Toaster } from '@/components/ui/sonner';
import { useOrganizationContext } from '@/context/OrganizationContext';
import { useUserContext } from '@/context/UserContext';
import { usePageTitle } from '@/context/PageTitleContext';

function Separator() {
  return <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />;
}

/** Organizations the caller belongs to, as a breadcrumb segment. */
function OrganizationSegment({ organizationId }: { organizationId: string }) {
  const { organizations, rememberOrganization } = useOrganizationContext();
  const current = organizations.find((organization) => organization.id === organizationId);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-1 px-2" data-testid="org-switcher-trigger">
          <span className="max-w-48 truncate">{current?.name ?? 'Organization'}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Organization</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={organizationId} data-testid="org-switcher">
          {organizations.length === 0 ? <DropdownMenuItem disabled>No organizations</DropdownMenuItem> : null}
          {organizations.map((organization) => {
            const id = organization.id ?? '';
            return (
              <DropdownMenuRadioItem
                key={id}
                value={id}
                className="data-[state=checked]:font-medium"
                data-testid={`org-item-${id}`}
                asChild
              >
                <NavLink to={`/organizations/${id}/sandboxes`} onClick={() => rememberOrganization(id)}>
                  <span className="truncate" title={organization.name}>
                    {organization.name}
                  </span>
                </NavLink>
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserSegment() {
  const { currentUser, signOut } = useUserContext();
  const label = currentUser?.nickname || currentUser?.name || currentUser?.email || 'Account';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-1 px-2" data-testid="user-menu-trigger">
          <span className="max-w-40 truncate">{label}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {currentUser?.email ? (
          <>
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              {currentUser.email}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <ThemeMenuItems />
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut} data-testid="user-menu-sign-out">
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppLayout() {
  const { orgId } = useParams();
  const title = usePageTitle();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
        <div className="flex h-14 items-center gap-2 px-4">
          <ProductSwitcher currentProductId="sandboxes" />
          {orgId ? (
            <>
              <Separator />
              <OrganizationSegment organizationId={orgId} />
            </>
          ) : null}
          {title ? (
            <>
              <Separator />
              <span className="max-w-64 truncate text-sm font-medium text-foreground" data-testid="breadcrumb-page">
                {title}
              </span>
            </>
          ) : null}
          <div className="ml-auto">
            <UserSegment />
          </div>
        </div>
      </header>
      <main className="flex flex-1 flex-col">
        <Outlet />
      </main>
      <Toaster />
    </div>
  );
}
