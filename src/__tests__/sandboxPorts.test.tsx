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

const { SandboxPorts } = await import('@/components/SandboxPorts');

function renderPorts(workloadId = 'workload-1') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <SandboxPorts workloadId={workloadId} />
    </QueryClientProvider>,
  );
}

/** The list lives behind the chip now, so every case starts by opening it. */
async function openPopover(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByTestId('sandbox-ports-trigger'));
  return screen.findByTestId('sandbox-ports-popover');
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

describe('SandboxPorts chip', () => {
  // Present even with nothing exposed, or nobody discovers the feature.
  it('reads None when the sandbox is serving nothing', async () => {
    renderPorts();
    expect((await screen.findByTestId('sandbox-ports-trigger')).textContent).toContain('None');
  });

  it('lists a pill per port, in port order', async () => {
    listExposures.mockResolvedValue({
      exposures: [exposure(8080, 'http://a.acme.agyn:8080'), exposure(3000, 'http://a.acme.agyn:3000')],
    });
    renderPorts();

    await screen.findByTestId('sandbox-port-pill-3000');
    const pills = screen.getAllByTestId(/sandbox-port-pill-/).map((pill) => pill.textContent);
    expect(pills).toEqual([':3000', ':8080']);
  });

  it('stops listing past three and counts the rest', async () => {
    listExposures.mockResolvedValue({
      exposures: [3000, 4000, 5000, 6000, 7000].map((port) => exposure(port, `http://a.acme.agyn:${port}`)),
    });
    renderPorts();

    await screen.findByTestId('sandbox-port-pill-3000');
    expect(screen.getAllByTestId(/sandbox-port-pill-/)).toHaveLength(3);
    expect(screen.getByTestId('sandbox-ports-trigger').textContent).toContain('+2');
  });
});

describe('SandboxPorts popover', () => {
  it('links each port at its full address', async () => {
    const user = userEvent.setup();
    listExposures.mockResolvedValue({
      exposures: [exposure(8080, 'http://a.acme.agyn:8080'), exposure(3000, 'http://a.acme.agyn:3000')],
    });
    renderPorts();
    await openPopover(user);

    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(links).toEqual(['http://a.acme.agyn:3000', 'http://a.acme.agyn:8080']);
  });

  it('exposes the port that was typed, against this workload', async () => {
    const user = userEvent.setup();
    renderPorts('workload-42');
    await openPopover(user);

    await user.click(screen.getByTestId('sandbox-port-add'));
    await user.type(screen.getByTestId('sandbox-port-input'), '3000{Enter}');

    await waitFor(() => expect(addExposure).toHaveBeenCalledWith({ workloadId: 'workload-42', port: 3000 }));
  });

  // Coercing would expose a port nobody asked for, so nothing is sent.
  it('refuses a port that is not a number and calls nothing', async () => {
    const user = userEvent.setup();
    renderPorts();
    await openPopover(user);

    await user.click(screen.getByTestId('sandbox-port-add'));
    await user.type(screen.getByTestId('sandbox-port-input'), '30x0{Enter}');

    await waitFor(() =>
      expect(screen.getByTestId('sandbox-port-input').getAttribute('aria-invalid')).toBe('true'),
    );
    expect(addExposure).not.toHaveBeenCalled();
  });

  // The service is idempotent, so this is not a failure and not a second row.
  it('sends nothing when the port is already exposed', async () => {
    const user = userEvent.setup();
    listExposures.mockResolvedValue({ exposures: [exposure(3000, 'http://a.acme.agyn:3000')] });
    renderPorts();
    await openPopover(user);

    await user.click(screen.getByTestId('sandbox-port-add'));
    await user.type(screen.getByTestId('sandbox-port-input'), '3000{Enter}');

    await waitFor(() => expect(screen.queryByTestId('sandbox-port-input')).toBeNull());
    expect(addExposure).not.toHaveBeenCalled();
  });

  it('removes the port whose control was used', async () => {
    const user = userEvent.setup();
    listExposures.mockResolvedValue({
      exposures: [exposure(3000, 'http://a.acme.agyn:3000'), exposure(8080, 'http://a.acme.agyn:8080')],
    });
    renderPorts('workload-42');
    await openPopover(user);

    await user.click(screen.getByLabelText('Stop exposing port 8080'));

    await waitFor(() => expect(removeExposure).toHaveBeenCalledWith({ workloadId: 'workload-42', port: 8080 }));
  });

  it('escape leaves the editor without sending anything', async () => {
    const user = userEvent.setup();
    renderPorts();
    await openPopover(user);

    await user.click(screen.getByTestId('sandbox-port-add'));
    await user.type(screen.getByTestId('sandbox-port-input'), '3000{Escape}');

    await waitFor(() => expect(screen.queryByTestId('sandbox-port-input')).toBeNull());
    expect(addExposure).not.toHaveBeenCalled();
  });
});
