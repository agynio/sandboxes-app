import type { Exposure } from '@/gen/agynio/api/expose/v1/expose_pb';

/** The widest port a TCP listener can hold. */
const MAX_PORT = 65535;

export type PortInput =
  | { ok: true; port: number }
  | { ok: false; reason: string };

/**
 * Reads a port out of what someone typed.
 *
 * Deliberately strict about what it accepts rather than coercing: `3000x` is a
 * typo, not port 3000, and silently exposing the wrong port is worse than
 * saying so.
 */
export function parsePort(value: string): PortInput {
  const trimmed = value.trim();
  if (trimmed === '') {
    return { ok: false, reason: 'Enter a port number.' };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, reason: 'A port is a number between 1 and 65535.' };
  }
  const port = Number(trimmed);
  if (port < 1 || port > MAX_PORT) {
    return { ok: false, reason: 'A port is a number between 1 and 65535.' };
  }
  return { ok: true, port };
}

/**
 * Exposures in port order.
 *
 * The service returns them in creation order, which is the order someone
 * happened to expose things in — not an order anyone scans a list by.
 */
export function sortExposures(exposures: readonly Exposure[]): Exposure[] {
  return [...exposures].sort((a, b) => a.port - b.port);
}

/**
 * The address to show for an exposure.
 *
 * `url` is what the service resolved and is authoritative. The hostname
 * fallback covers a record written before the address was stored on it, which
 * reconciliation repairs on its next pass — showing nothing in the meantime
 * would read as "this port is not reachable", which is false.
 */
export function exposureAddress(exposure: Exposure): string {
  const url = exposure.url?.trim();
  if (url) return url;
  const hostname = exposure.hostname?.trim();
  return hostname ? `http://${hostname}:${exposure.port}` : '';
}

/**
 * The host every port on this sandbox shares.
 *
 * An address is derived from the sandbox, not the exposure, so every row has
 * the same host — showing it once is what lets a row shrink to its port.
 */
export function sharedHost(exposures: readonly Exposure[]): string {
  for (const exposure of exposures) {
    const hostname = exposure.hostname?.trim();
    if (hostname) return hostname;
    // A record from before the hostname was stored still carries it in the url.
    const fromUrl = exposure.url?.trim().replace(/^https?:\/\//, '').split(':')[0];
    if (fromUrl) return fromUrl;
  }
  return '';
}

/**
 * The address with its middle removed, for a row that sits under the full host.
 *
 * The row does not need to repeat what the header already says — it needs to
 * show what copying will give you, which the tail and the port carry.
 */
export function elideAddress(address: string): string {
  const match = /^(https?:\/\/)([^/]+?)(:\d+)?$/.exec(address.trim());
  if (!match) return address;
  const [, scheme, host, port = ''] = match;
  const labels = host.split('.');
  if (labels.length <= 2) return address;
  return `${scheme}…${labels.slice(-2).join('.')}${port}`;
}

/** Whether a port already appears in the list, so the form can say so. */
export function isPortExposed(exposures: readonly Exposure[], port: number): boolean {
  return exposures.some((exposure) => exposure.port === port);
}
