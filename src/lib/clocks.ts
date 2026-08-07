import { useEffect, useState } from 'react';
import type { Timestamp } from '@bufbuild/protobuf/wkt';
import { timestampDate } from '@bufbuild/protobuf/wkt';

/**
 * Both of a sandbox's bounds are derived here rather than served: the record
 * carries the durations and the timestamps they run from, so a countdown is
 * arithmetic, not another request.
 */

const DURATION_PATTERN = /^(\d+(?:\.\d+)?)(ns|us|ms|s|m|h)$/;

const UNIT_MS: Record<string, number> = {
  ns: 1e-6,
  us: 1e-3,
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
};

/** Parses a Go duration string. Null when absent or unparseable. */
export function parseDurationMs(value: string | undefined): number | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;

  // Go prints compound durations ("1h30m0s"), so accumulate every component.
  let total = 0;
  let matched = false;
  const parts = trimmed.match(/\d+(?:\.\d+)?(?:ns|us|ms|s|m|h)/g);
  if (!parts) return null;
  for (const part of parts) {
    const match = DURATION_PATTERN.exec(part);
    if (!match) return null;
    total += Number(match[1]) * UNIT_MS[match[2]];
    matched = true;
  }
  return matched ? total : null;
}

/** Rounded to the largest useful unit — a countdown, not a stopwatch. */
export function formatRemaining(ms: number): string {
  if (ms <= 0) return 'now';
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const remainderMinutes = minutes % 60;
    return remainderMinutes ? `${hours}h ${remainderMinutes}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const remainderHours = hours % 24;
  return remainderHours ? `${days}d ${remainderHours}h` : `${days}d`;
}

export function remainingMs(from: Date | null, durationMs: number | null, now: number): number | null {
  if (!from || durationMs === null) return null;
  return from.getTime() + durationMs - now;
}

export function toDate(timestamp: Timestamp | undefined): Date | null {
  return timestamp ? timestampDate(timestamp) : null;
}

/** Ticks once a second so both clocks move without polling the API. */
export function useNow(enabled = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const timer = globalThis.setInterval(() => setNow(Date.now()), 1000);
    return () => globalThis.clearInterval(timer);
  }, [enabled]);
  return now;
}
