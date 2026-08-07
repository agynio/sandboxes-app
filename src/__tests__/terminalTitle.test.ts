import { describe, expect, it } from 'vitest';
import { deriveTerminalLabel, parseOsc7Cwd, shortenPath } from '@/lib/terminalTitle';

describe('parseOsc7Cwd', () => {
  it('takes the path and drops the hostname nobody reads', () => {
    expect(parseOsc7Cwd('file://sandbox-abc/workspace/api')).toBe('/workspace/api');
    expect(parseOsc7Cwd('file:///workspace')).toBe('/workspace');
  });

  it('decodes percent-escapes so a spaced directory reads as one', () => {
    expect(parseOsc7Cwd('file://host/work%20space/my%20app')).toBe('/work space/my app');
  });

  it('keeps the raw path when the escaping is malformed', () => {
    expect(parseOsc7Cwd('file://host/bad%ZZpath')).toBe('/bad%ZZpath');
  });

  it('ignores payloads that are not file URLs', () => {
    expect(parseOsc7Cwd('')).toBeNull();
    expect(parseOsc7Cwd('https://example.com/x')).toBeNull();
    expect(parseOsc7Cwd('file://host-with-no-path')).toBeNull();
  });
});

describe('shortenPath', () => {
  it('keeps the last segment, which is what identifies a directory', () => {
    expect(shortenPath('/workspace/api')).toBe('api');
    expect(shortenPath('/workspace/api/')).toBe('api');
  });

  it('renders the root as itself rather than as empty', () => {
    expect(shortenPath('/')).toBe('/');
    expect(shortenPath('')).toBe('/');
  });
});

describe('deriveTerminalLabel', () => {
  it('prefers an explicit title over the directory', () => {
    expect(deriveTerminalLabel('vim README.md', '/workspace/api')).toBe('vim README.md');
  });

  it('falls back to the directory when no title is announced', () => {
    expect(deriveTerminalLabel(null, '/workspace/api')).toBe('api');
    expect(deriveTerminalLabel('   ', '/workspace/api')).toBe('api');
  });

  it('reports nothing when the shell announces nothing, so the caller can number it', () => {
    expect(deriveTerminalLabel(null, null)).toBeNull();
    expect(deriveTerminalLabel('', null)).toBeNull();
  });
});
