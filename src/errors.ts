import type { ErrorCode } from './contract.js';
import { escapeControls } from './escape.js';

/** A failure that is reported to the user with a stable code instead of a stack trace. */
export class EvaError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** Quotes a path for a message, keeping Windows separators readable. */
export function quotePath(path: string): string {
  return `"${escapeControls(path)}"`;
}

/** Converts a Node.js system error about `path` into an `EvaError`. Other errors are rethrown. */
export function toPathError(
  error: unknown,
  subject: 'configuration file' | 'workspace',
  path: string,
  codes: { readonly notFound: ErrorCode; readonly unreadable: ErrorCode },
): never {
  if (!(error instanceof Error && 'syscall' in error && 'code' in error)) {
    throw error;
  }
  const code = String(error.code);
  const target = `${subject} ${quotePath(path)}`;
  if (code === 'ENOENT' || code === 'ENOTDIR') {
    throw new EvaError(codes.notFound, `Cannot find ${target}`);
  }
  const reason = code === 'EACCES' || code === 'EPERM' ? 'permission denied' : code;
  throw new EvaError(codes.unreadable, `Cannot read ${target}: ${reason}`);
}
