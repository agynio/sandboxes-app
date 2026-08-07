import { ChevronRight, ChevronsUpDownIcon, LogOutIcon } from 'lucide-react';
import { NavLink, Outlet, useParams } from 'react-router-dom';
import { OrganizationMenuItems } from '@/components/OrganizationSwitcher';
import { ProductSwitcher } from '@/components/ProductSwitcher';
import { ThemeMenuItems } from '@/components/ThemeMenuItems';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Toaster } from '@/components/ui/sonner';
import { useOrganizationContext } from '@/context/OrganizationContext';
import { usePageTitle } from '@/context/PageTitleContext';
import { useUserContext } from '@/context/UserContext';

function getInitials(name: string | null | undefined): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase() || 'U';
}

/** Who is signed in, where, and the organization switcher — as in the Console. */
function UserMenu() {
  const { currentUser, signOut } = useUserContext();
  const { organizations } = useOrganizationContext();
  const { orgId } = useParams();
  const selectedOrganization = organizations.find((organization) => organization.id === orgId);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted"
          data-testid="user-menu-trigger"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
            {getInitials(currentUser?.name ?? currentUser?.email)}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm text-foreground">
              {currentUser?.email ?? currentUser?.name ?? 'Signed in'}
            </p>
            <p className="truncate text-xs text-muted-foreground" data-testid="user-menu-org">
              {selectedOrganization?.name ?? 'No organization'}
            </p>
          </div>
          <ChevronsUpDownIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64" data-testid="user-menu">
        {/* The trigger already shows who is signed in and where. */}
        <OrganizationMenuItems />
        <DropdownMenuSeparator />
        <ThemeMenuItems />
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => signOut()} data-testid="user-menu-signout">
          <LogOutIcon className="h-4 w-4" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Chevron() {
  return <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />;
}

export function AppLayout() {
  const title = usePageTitle();
  const { orgId } = useParams();

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <header className="shrink-0 border-b border-border bg-background">
        <div className="flex h-14 items-center gap-2 px-4">
          <ProductSwitcher currentProductId="sandboxes" />
          {/* The way back out of a page lives here rather than in the page, so
              it sits in the same place on every one of them. */}
          {title && orgId ? (
            <>
              <Chevron />
              <NavLink
                to={`/organizations/${orgId}/sandboxes`}
                className="rounded px-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
                data-testid="breadcrumb-sandboxes"
              >
                Sandboxes
              </NavLink>
            </>
          ) : null}
          {title ? (
            <>
              <Chevron />
              <span className="max-w-64 truncate text-sm font-medium text-foreground" data-testid="breadcrumb-page">
                {title}
              </span>
            </>
          ) : null}
          <div className="ml-auto">
            <UserMenu />
          </div>
        </div>
      </header>
      {/* min-h-0 so a page that wants the viewport — the terminal — can have it
          instead of growing the document. */}
      <main className="flex min-h-0 flex-1 flex-col overflow-auto">
        <Outlet />
      </main>
      <Toaster />
    </div>
  );
}
