import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const listExposures = vi.fn();
const addExposure = vi.fn();
const removeExposure = vi.fn();

vi.mock('@/api/client', () => ({
  exposeClient: {
    listExposures: (...args: unknown[]) => listExposures(...args),
    addExposure: (...args: unknown[]) => addExposure(...args),
    removeExposure: (...args: unknown[]) => removeExposure(...args),
  },
}));

const toastError = vi.fn();
vi.mock('sonner', () => ({ toast: { error: (...args: unknown[]) => toastError(...args) } }));

const { SandboxPorts } = await import('@/components/SandboxPorts');

function renderPorts(workloadId = 'workload-1') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <SandboxPorts workloadId={workloadId} />
    </QueryClientProvider>,
  );
}

function exposure(port: number, url: string) {
  return { meta: { id: `exposure-${port}` }, port, url, hostname: '' };
}

// Vitest is not configured with globals, so auto-cleanup is not installed and
// each render would otherwise stack on the last one's DOM.
afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  listExposures.mockResolvedValue({ exposures: [] });
  addExposure.mockResolvedValue({});
  removeExposure.mockResolvedValue({});
});

describe('SandboxPorts', () => {
  it('says nothing is exposed rather than showing an empty row', async () => {
    renderPorts();
    expect(await screen.findByTestId('sandbox-ports-empty')).toBeTruthy();
  });

  it('lists exposed ports in port order with their addresses', async () => {
    listExposures.mockResolvedValue({
      exposures: [
        exposure(8080, 'http://super-sandbox.acme.agyn:8080'),
        exposure(3000, 'http://super-sandbox.acme.agyn:3000'),
      ],
    });
    renderPorts();

    await screen.findByTestId('sandbox-port-3000');
    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(links).toEqual([
      'http://super-sandbox.acme.agyn:3000',
      'http://super-sandbox.acme.agyn:8080',
    ]);
  });

  it('exposes the port that was typed, against this workload', async () => {
    const user = userEvent.setup();
    renderPorts('workload-42');
    await screen.findByTestId('sandbox-ports-empty');

    await user.type(screen.getByTestId('sandbox-port-input'), '3000');
    await user.click(screen.getByTestId('sandbox-port-expose'));

    await waitFor(() => expect(addExposure).toHaveBeenCalledWith({ workloadId: 'workload-42', port: 3000 }));
  });

  // Coercing would expose a port nobody asked for, so the request is not made.
  it('refuses a port that is not a number and calls nothing', async () => {
    const user = userEvent.setup();
    renderPorts();
    await screen.findByTestId('sandbox-ports-empty');

    await user.type(screen.getByTestId('sandbox-port-input'), '30x0');
    await user.click(screen.getByTestId('sandbox-port-expose'));

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(addExposure).not.toHaveBeenCalled();
  });

  it('removes the port whose control was used', async () => {
    const user = userEvent.setup();
    listExposures.mockResolvedValue({
      exposures: [exposure(3000, 'http://a.acme.agyn:3000'), exposure(8080, 'http://a.acme.agyn:8080')],
    });
    renderPorts('workload-42');

    await user.click(await screen.findByTestId('sandbox-port-remove-8080'));

    await waitFor(() => expect(removeExposure).toHaveBeenCalledWith({ workloadId: 'workload-42', port: 8080 }));
  });
});
