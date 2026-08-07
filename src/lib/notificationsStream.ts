import { notificationsClient } from '@/api/client';
import type { NotificationEnvelope } from '@/gen/agynio/api/notifications/v1/notifications_pb';

/**
 * One Notifications subscription for the whole app.
 *
 * Transport is a `NotificationsGateway.Subscribe` server stream over ConnectRPC
 * — the same endpoint every other client uses, on this app's own origin.
 *
 * Rooms are fixed for the life of a stream, so changing them aborts the
 * in-flight request and redials. That is also why a room change fires the
 * reconnect listeners: the new rooms may have published while nothing was
 * subscribed, and only a refetch closes that window.
 */

const RECONNECT_DELAY_MS = 3000;

type EnvelopeListener = (envelope: NotificationEnvelope) => void;
type ReconnectListener = () => void;

function normalizeRooms(rooms: readonly string[]): string[] {
  const unique = new Set<string>();
  for (const room of rooms) {
    const trimmed = room.trim();
    if (trimmed) unique.add(trimmed);
  }
  return Array.from(unique).sort();
}

class NotificationsStream {
  private abortController: AbortController | null = null;
  private listeners = new Set<EnvelopeListener>();
  private reconnectListeners = new Set<ReconnectListener>();
  private rooms: string[] = [];
  private roomsKey = '';
  private hasConnected = false;
  private reconnectTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

  onEnvelope(cb: EnvelopeListener): () => void {
    this.listeners.add(cb);
    this.ensureConnected();
    return () => {
      this.listeners.delete(cb);
      this.maybeDisconnect();
    };
  }

  onReconnect(cb: ReconnectListener): () => void {
    this.reconnectListeners.add(cb);
    this.ensureConnected();
    return () => {
      this.reconnectListeners.delete(cb);
      this.maybeDisconnect();
    };
  }

  setRooms(rooms: readonly string[]): void {
    const normalized = normalizeRooms(rooms);
    const nextKey = JSON.stringify(normalized);
    if (nextKey === this.roomsKey) return;
    this.rooms = normalized;
    this.roomsKey = nextKey;

    if (this.rooms.length === 0) {
      this.disconnect();
      return;
    }
    if (this.abortController) {
      this.restart();
      return;
    }
    this.ensureConnected();
  }

  private ensureConnected(): void {
    if (this.abortController) return;
    if (this.rooms.length === 0) return;
    if (this.listeners.size === 0 && this.reconnectListeners.size === 0) return;
    this.abortController = new AbortController();
    void this.run();
  }

  private maybeDisconnect(): void {
    if (this.listeners.size > 0 || this.reconnectListeners.size > 0) return;
    this.disconnect();
  }

  private disconnect({ resetConnectionState = true } = {}): void {
    this.clearReconnectTimer();
    this.abortController?.abort();
    this.abortController = null;
    if (resetConnectionState) this.hasConnected = false;
  }

  /** Keeps hasConnected so a room change still reports as a reconnect. */
  private restart(): void {
    if (!this.abortController) return;
    this.disconnect({ resetConnectionState: false });
    this.ensureConnected();
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer === null) return;
    globalThis.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private scheduleReconnect(): void {
    if (this.listeners.size === 0 && this.reconnectListeners.size === 0) return;
    const controller = this.abortController;
    if (!controller) return;
    this.clearReconnectTimer();
    this.reconnectTimer = globalThis.setTimeout(() => {
      this.reconnectTimer = null;
      // A later disconnect/restart swapped the controller; that run owns the stream now.
      if (this.abortController !== controller || controller.signal.aborted) return;
      void this.run();
    }, RECONNECT_DELAY_MS);
  }

  private async run(): Promise<void> {
    const controller = this.abortController;
    if (!controller) return;
    const rooms = [...this.rooms];
    const isReconnect = this.hasConnected;
    this.hasConnected = true;
    if (isReconnect) {
      for (const listener of this.reconnectListeners) listener();
    }

    try {
      for await (const response of notificationsClient.subscribe({ rooms }, { signal: controller.signal })) {
        const envelope = response.envelope;
        if (!envelope) continue;
        for (const listener of this.listeners) listener(envelope);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      console.warn('[notifications] stream error', error);
    }
    // A clean end is still an end: the server closed and nothing is watching.
    if (controller.signal.aborted) return;
    this.scheduleReconnect();
  }
}

export const notificationsStream = new NotificationsStream();
