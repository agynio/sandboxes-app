/**
 * Tab labels, derived the way a terminal emulator derives them.
 *
 * Two escape sequences carry it, and the shell inside decides whether to emit
 * either. `OSC 0`/`OSC 2` set a title outright — what a prompt hook or a
 * full-screen program like vim announces. `OSC 7` reports the working
 * directory as a file:// URL, which many shells emit on every prompt.
 *
 * Neither is guaranteed: a bare `sh` in a minimal image emits nothing, and the
 * platform deliberately injects no shell configuration, so the caller falls
 * back to a positional name.
 */

/** Extracts the path from an `OSC 7` payload (`file://host/path`). */
export function parseOsc7Cwd(data: string): string | null {
  const trimmed = data.trim();
  if (!trimmed.startsWith('file://')) return null;
  const withoutScheme = trimmed.slice('file://'.length);
  // The host segment runs to the first slash and is usually the container's
  // hostname, which means nothing to the person reading the tab.
  const slash = withoutScheme.indexOf('/');
  if (slash === -1) return null;
  const path = withoutScheme.slice(slash);
  try {
    return decodeURIComponent(path) || null;
  } catch {
    // A malformed percent-escape is not worth losing the path over.
    return path || null;
  }
}

/** The last segment, which is what identifies a directory at a glance. */
export function shortenPath(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  if (!trimmed) return '/';
  const segments = trimmed.split('/');
  return segments[segments.length - 1] || '/';
}

/**
 * An explicit title wins: the shell or the program running in it chose it,
 * while the directory is only ever an inference.
 */
export function deriveTerminalLabel(title: string | null, cwd: string | null): string | null {
  const trimmedTitle = title?.trim();
  if (trimmedTitle) return trimmedTitle;
  if (cwd) return shortenPath(cwd);
  return null;
}
