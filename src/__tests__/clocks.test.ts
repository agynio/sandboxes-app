import { describe, expect, it } from 'vitest';
import { formatRemaining, parseDurationMs, remainingMs } from '@/lib/clocks';

describe('parseDurationMs', () => {
  it('parses single-unit Go durations', () => {
    expect(parseDurationMs('30m')).toBe(30 * 60_000);
    expect(parseDurationMs('72h')).toBe(72 * 3_600_000);
    expect(parseDurationMs('45s')).toBe(45_000);
  });

  it('sums compound durations, which is how Go prints them', () => {
    expect(parseDurationMs('1h30m0s')).toBe(90 * 60_000);
    expect(parseDurationMs('2h15m')).toBe(135 * 60_000);
  });

  it('returns null for absent or unparseable values', () => {
    expect(parseDurationMs(undefined)).toBeNull();
    expect(parseDurationMs('')).toBeNull();
    expect(parseDurationMs('   ')).toBeNull();
    expect(parseDurationMs('forever')).toBeNull();
  });
});

describe('formatRemaining', () => {
  it('drops to the largest useful unit', () => {
    expect(formatRemaining(45_000)).toBe('45s');
    expect(formatRemaining(20 * 60_000)).toBe('20m');
    expect(formatRemaining(3 * 3_600_000)).toBe('3h');
    expect(formatRemaining(90 * 60_000)).toBe('1h 30m');
    expect(formatRemaining(50 * 3_600_000)).toBe('2d 2h');
  });

  it('reports an elapsed bound as due rather than negative', () => {
    expect(formatRemaining(0)).toBe('now');
    expect(formatRemaining(-5_000)).toBe('now');
  });
});

describe('remainingMs', () => {
  const created = new Date('2026-08-07T12:00:00Z');

  it('counts down from the anchor plus the duration', () => {
    const now = new Date('2026-08-07T13:00:00Z').getTime();
    expect(remainingMs(created, parseDurationMs('3h'), now)).toBe(2 * 3_600_000);
  });

  it('is null when either input is missing, so the UI can omit the clock', () => {
    expect(remainingMs(null, 1000, Date.now())).toBeNull();
    expect(remainingMs(created, null, Date.now())).toBeNull();
  });
});
