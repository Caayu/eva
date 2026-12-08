import { closeSync, constants, fstatSync, openSync, readSync, statSync } from 'node:fs';
import type { Stats } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { ConfigData, ValueSource } from './contract.js';
import { resolveEnvironment } from './environment.js';
import { EvaError, quotePath, toPathError } from './errors.js';
import { safeStringify } from './escape.js';

/** Far more than any valid configuration needs; avoids loading arbitrarily large files. */
export const MAX_CONFIG_BYTES = 64 * 1024;

/** Settings that a configuration file may contain. Paths are already absolute. */
interface FileSettings {
  readonly workspace?: string;
}

/** Paths exactly as given on the command line. */
export interface ConfigOptions {
  readonly cwd?: string | undefined;
  readonly config?: string | undefined;
}

function invalidConfig(path: string, reason: string): EvaError {
  return new EvaError('CONFIG_INVALID', `Configuration file ${quotePath(path)} ${reason}`);
}

/** Throws unless the status is that of a regular file. */
function assertRegularFile(stats: Stats, path: string): void {
  if (!stats.isFile()) {
    throw new EvaError('CONFIG_UNREADABLE', `Configuration path is not a file: ${quotePath(path)}`);
  }
}

/**
 * Reads a regular file of at most `MAX_CONFIG_BYTES`. The limit applies to the bytes actually read,
 * so it holds even if the file changes meanwhile.
 */
function readBounded(path: string): Buffer {
  // Spares devices from being opened at all. The path may be replaced right after, so only the check
  // on the descriptor below is decisive.
  assertRegularFile(statSync(path), path);
  // Without O_NONBLOCK, opening a FIFO waits for a writer. Windows does not define the flag, and the
  // missing value adds nothing.
  const descriptor = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    // Windows reports a named pipe as a file in `stat`, but not here.
    assertRegularFile(fstatSync(descriptor), path);

    // One byte beyond the limit tells an oversized file apart from one that just fits.
    const buffer = Buffer.alloc(MAX_CONFIG_BYTES + 1);
    let length = 0;
    let count: number;
    do {
      count = readSync(descriptor, buffer, length, buffer.length - length, null);
      length += count;
    } while (count > 0 && length < buffer.length);

    if (length > MAX_CONFIG_BYTES) {
      throw invalidConfig(path, `is larger than ${String(MAX_CONFIG_BYTES)} bytes`);
    }
    return buffer.subarray(0, length);
  } finally {
    closeSync(descriptor);
  }
}

function readConfigText(path: string): string {
  let bytes: Buffer;

  try {
    bytes = readBounded(path);
  } catch (error) {
    if (error instanceof EvaError) {
      throw error;
    }
    toPathError(error, 'configuration file', path, {
      notFound: 'CONFIG_NOT_FOUND',
      unreadable: 'CONFIG_UNREADABLE',
    });
  }

  try {
    // Removes a leading byte order mark, which some Windows editors write.
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw invalidConfig(path, 'is not valid UTF-8');
  }
}

/** Loads and validates the JSON configuration file at an absolute path. */
function loadConfigFile(path: string): FileSettings {
  const text = readConfigText(path);

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // The parser message is dropped on purpose: it quotes the file, which may hold secrets.
    throw invalidConfig(path, 'is not valid JSON');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw invalidConfig(path, 'must contain a JSON object');
  }

  const unknownField = Object.keys(value).find((key) => key !== 'workspace');
  if (unknownField !== undefined) {
    throw invalidConfig(path, `has an unknown field: ${safeStringify(unknownField)}`);
  }
  if (!('workspace' in value)) {
    return {};
  }

  const { workspace } = value;
  if (typeof workspace !== 'string' || workspace === '' || workspace.includes('\0')) {
    throw invalidConfig(path, 'has an invalid "workspace": expected a non-empty path string');
  }
  // Relative paths are relative to the file, so its meaning does not depend on where EVA runs.
  return { workspace: resolve(dirname(path), workspace) };
}

/**
 * Combines command-line options, the optional configuration file and defaults, in that order of
 * precedence. `workingDirectory` must be absolute.
 */
export function resolveConfiguration(options: ConfigOptions, workingDirectory: string): ConfigData {
  const configFile =
    options.config === undefined ? null : resolve(workingDirectory, options.config);
  // A requested file is always validated, even if the command line overrides all of it.
  const settings = configFile === null ? {} : loadConfigFile(configFile);

  let workspace = workingDirectory;
  let source: ValueSource = 'default';
  if (options.cwd !== undefined) {
    workspace = resolve(workingDirectory, options.cwd);
    source = 'cli';
  } else if (settings.workspace !== undefined) {
    workspace = settings.workspace;
    source = 'config';
  }

  return {
    environment: resolveEnvironment(workingDirectory, workspace),
    configFile,
    sources: { workspace: source },
  };
}
