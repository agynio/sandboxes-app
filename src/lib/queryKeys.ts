export const sandboxKeys = {
  list: (organizationId: string) => ['sandboxes', organizationId, 'list'] as const,
  detail: (sandboxId: string) => ['sandboxes', sandboxId, 'detail'] as const,
  shares: (sandboxId: string) => ['sandboxes', sandboxId, 'shares'] as const,
  // Keyed by workload: exposures belong to the workload, and a restart makes
  // them a different set even though the sandbox is the same.
  exposures: (workloadId: string) => ['sandboxes', 'exposures', workloadId] as const,
};

export const environmentKeys = {
  list: (organizationId: string) => ['environments', organizationId, 'list'] as const,
  detail: (environmentId: string) => ['environments', environmentId, 'detail'] as const,
  volumes: (environmentId: string) => ['environments', environmentId, 'volumes'] as const,
};

export const organizationKeys = {
  memberships: ['organizations', 'memberships'] as const,
};
