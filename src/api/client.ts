import { createClient } from '@connectrpc/connect';
import { createConnectTransport } from '@connectrpc/connect-web';
import { authInterceptor } from '@/auth';
import { config } from '@/config';
import { AgentsGateway } from '@/gen/agynio/api/gateway/v1/agents_pb';
import { ExposeGateway } from '@/gen/agynio/api/gateway/v1/expose_pb';
import { GroupsGateway } from '@/gen/agynio/api/gateway/v1/groups_pb';
import { NotificationsGateway } from '@/gen/agynio/api/gateway/v1/notifications_pb';
import { OrganizationsGateway } from '@/gen/agynio/api/gateway/v1/organizations_pb';
import { RunnersGateway } from '@/gen/agynio/api/gateway/v1/runners_pb';
import { TerminalGateway } from '@/gen/agynio/api/gateway/v1/terminal_pb';
import { UsersGateway } from '@/gen/agynio/api/gateway/v1/users_pb';

const transport = createConnectTransport({
  baseUrl: config.apiBaseUrl,
  interceptors: [authInterceptor],
});

export const agentsClient = createClient(AgentsGateway, transport);
export const exposeClient = createClient(ExposeGateway, transport);
export const groupsClient = createClient(GroupsGateway, transport);
export const notificationsClient = createClient(NotificationsGateway, transport);
export const organizationsClient = createClient(OrganizationsGateway, transport);
export const runnersClient = createClient(RunnersGateway, transport);
export const terminalClient = createClient(TerminalGateway, transport);
export const usersClient = createClient(UsersGateway, transport);
