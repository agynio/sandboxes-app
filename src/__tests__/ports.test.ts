import { describe, expect, it } from 'vitest';
import type { Exposure } from '@/gen/agynio/api/expose/v1/expose_pb';
import {
  elideAddress,
  exposureAddress,
  isPortExposed,
  parsePort,
  sharedHost,
  sortExposures,
} from '@/lib/ports';

function exposure(port: number, fields: Partial<Exposure> = {}): Exposure {
  return { port, url: '', hostname: '', ...fields } as Exposure;
}

describe('parsePort', () => {
  it('accepts a port in range', () => {
    expect(parsePort('3000')).toEqual({ ok: true, port: 3000 });
    expect(parsePort('1')).toEqual({ ok: true, port: 1 });
    expect(parsePort('65535')).toEqual({ ok: true, port: 65535 });
  });

  it('tolerates surrounding whitespace, which pasting produces', () => {
    expect(parsePort('  8080 ')).toEqual({ ok: true, port: 8080 });
  });

  it('rejects an empty value with its own message', () => {
    expect(parsePort('')).toEqual({ ok: false, reason: 'Enter a port number.' });
    expect(parsePort('   ')).toEqual({ ok: false, reason: 'Enter a port number.' });
  });

  it('rejects out-of-range ports', () => {
    expect(parsePort('0').ok).toBe(false);
    expect(parsePort('65536').ok).toBe(false);
    expect(parsePort('-1').ok).toBe(false);
  });

  // Coercing would expose port 3000 for someone who meant something else, and
  // they would have no way to tell from the result.
  it('rejects anything that is not purely digits rather than coercing it', () => {
    expect(parsePort('3000x').ok).toBe(false);
    expect(parsePort('3000.5').ok).toBe(false);
    expect(parsePort('0x1f').ok).toBe(false);
    expect(parsePort('3 000').ok).toBe(false);
    expect(parsePort('1e3').ok).toBe(false);
  });
});

describe('sortExposures', () => {
  it('orders by port, not by when each was exposed', () => {
    const sorted = sortExposures([exposure(8080), exposure(3000), exposure(443)]);
    expect(sorted.map((item) => item.port)).toEqual([443, 3000, 8080]);
  });

  it('does not mutate its input', () => {
    const input = [exposure(8080), exposure(3000)];
    sortExposures(input);
    expect(input.map((item) => item.port)).toEqual([8080, 3000]);
  });
});

describe('exposureAddress', () => {
  it('prefers the url the service resolved', () => {
    expect(exposureAddress(exposure(3000, { url: 'http://super-sandbox.acme.agyn:3000' }))).toBe(
      'http://super-sandbox.acme.agyn:3000',
    );
  });

  // A record written before the address was stored on it still resolves;
  // showing nothing would read as "not reachable", which is false.
  it('falls back to the hostname and port', () => {
    expect(exposureAddress(exposure(3000, { hostname: 'super-sandbox.acme.agyn' }))).toBe(
      'http://super-sandbox.acme.agyn:3000',
    );
  });

  it('returns empty when it has neither', () => {
    expect(exposureAddress(exposure(3000))).toBe('');
  });
});

describe('isPortExposed', () => {
  it('reports whether the port is already in the list', () => {
    const exposures = [exposure(3000), exposure(8080)];
    expect(isPortExposed(exposures, 3000)).toBe(true);
    expect(isPortExposed(exposures, 5432)).toBe(false);
  });
});

describe('sharedHost', () => {
  it('returns the host every port shares', () => {
    expect(sharedHost([exposure(3000, { hostname: 'super-sandbox.acme.agyn' })])).toBe(
      'super-sandbox.acme.agyn',
    );
  });

  it('recovers it from the url when the record predates the field', () => {
    expect(sharedHost([exposure(3000, { url: 'http://super-sandbox.acme.agyn:3000' })])).toBe(
      'super-sandbox.acme.agyn',
    );
  });

  it('returns empty for no exposures', () => {
    expect(sharedHost([])).toBe('');
  });
});

describe('elideAddress', () => {
  it('drops the middle, keeping what copying gives you', () => {
    expect(elideAddress('http://brave-panda-d0dd759c.agyn.agyn:3000')).toBe('http://…agyn.agyn:3000');
  });

  it('leaves a host too short to elide alone', () => {
    expect(elideAddress('http://acme.agyn:3000')).toBe('http://acme.agyn:3000');
  });

  it('passes through anything it does not recognise', () => {
    expect(elideAddress('')).toBe('');
    expect(elideAddress('not-a-url')).toBe('not-a-url');
  });
});
