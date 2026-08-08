import { beforeEach, describe, expect, it, vi } from 'vitest';

const createTerminalSession = vi.fn();

vi.mock('@/api/client', () => ({
  terminalClient: {
    createTerminalSession: (...args: unknown[]) => createTerminalSession(...args),
  },
}));

/** Captures what the client writes, and when. */
class FakeWebSocket {
  static OPEN = 1;
  static instances: FakeWebSocket[] = [];

  readyState = 0;
  binaryType = '';
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }

  send(data: unknown) {
    if (typeof data === 'string') this.sent.push(data);
  }

  close() {
    this.readyState = 3;
  }

  /** The browser opening the socket, once the client has wired its handlers. */
  connect() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function handlers() {
  return {
    onOutput: vi.fn(),
    onExit: vi.fn(),
    onError: vi.fn(),
    onStateChange: vi.fn(),
  };
}

beforeEach(() => {
  FakeWebSocket.instances = [];
  createTerminalSession.mockReset();
  vi.stubGlobal('WebSocket', FakeWebSocket);
});

describe('the size the PTY is created with', () => {
  it('is the one measured while the ticket was in flight, not the one open() was called with', async () => {
    // The ticket round trip is where a fit lands: xterm reports its 80x24
    // default until something measures it, and that measurement arrives after
    // open() has already been called with the default.
    let issueTicket: (value: unknown) => void = () => {};
    createTerminalSession.mockReturnValue(
      new Promise((resolve) => {
        issueTicket = resolve;
      }),
    );

    const { TerminalSession } = await import('@/lib/terminalSession');
    const session = new TerminalSession(handlers());

    void session.open({ workloadId: 'w', containerName: 'main', cols: 80, rows: 24 });
    session.resize(203, 51);

    issueTicket({ ticket: 't', websocketUrl: 'wss://terminal.test/terminal' });
    await flush();

    const socket = FakeWebSocket.instances[0];
    expect(socket).toBeDefined();
    socket.connect();

    // A PTY narrower than the renderer makes the shell's line editor wrap at a
    // column nothing on screen does, and it redraws over its own output.
    expect(JSON.parse(socket.sent[0])).toEqual({ type: 'resize', cols: 203, rows: 51 });
  });

  it('is the one open() was called with when nothing resized in between', async () => {
    createTerminalSession.mockResolvedValue({ ticket: 't', websocketUrl: 'wss://terminal.test/terminal' });

    const { TerminalSession } = await import('@/lib/terminalSession');
    const session = new TerminalSession(handlers());

    await session.open({ workloadId: 'w', containerName: 'main', cols: 120, rows: 40 });
    const socket = FakeWebSocket.instances[0];
    socket.connect();

    expect(JSON.parse(socket.sent[0])).toEqual({ type: 'resize', cols: 120, rows: 40 });
  });

  it('refuses a zero dimension, which the proxy rejects outright', async () => {
    createTerminalSession.mockResolvedValue({ ticket: 't', websocketUrl: 'wss://terminal.test/terminal' });

    const { TerminalSession } = await import('@/lib/terminalSession');
    const session = new TerminalSession(handlers());

    // A hidden pane measures zero.
    await session.open({ workloadId: 'w', containerName: 'main', cols: 0, rows: 0 });
    const socket = FakeWebSocket.instances[0];
    socket.connect();

    expect(JSON.parse(socket.sent[0])).toEqual({ type: 'resize', cols: 1, rows: 1 });
  });
});
