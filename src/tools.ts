import { accessSync, constants, lstatSync, realpathSync, statSync } from 'node:fs';
import { posix, win32 } from 'node:path';
import type { DoctorData, ToolId, ToolReport, ToolStatus } from './contract.js';

/** What discovery depends on. Only these two environment variables are ever needed. */
export interface DiscoveryHost {
  readonly platform: NodeJS.Platform;
  /** Value of `PATH`. */
  readonly searchPath: string | undefined;
  /** Value of `PATHEXT`; only used on Windows. */
  readonly pathExt: string | undefined;
}

/** Command names of each tool, most preferred first. */
function toolCommands(platform: NodeJS.Platform): readonly (readonly [ToolId, string[]])[] {
  return [
    ['node', ['node']],
    ['npm', ['npm']],
    ['git', ['git']],
    ['ripgrep', ['rg']],
    // `python3` on Windows is often only a Microsoft Store alias, so it comes last there.
    ['python', platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python']],
    ['rust', ['rustc']],
    ['cargo', ['cargo']],
    ['cmake', ['cmake']],
    ['gcc', ['gcc']],
    ['clang', ['clang']],
    ['msvc', ['cl']],
  ];
}

/**
 * Splits `PATH` into the directories worth searching. Relative entries would depend on the current
 * directory. On Windows only drive paths are accepted, which also keeps discovery from contacting
 * network shares named by UNC paths.
 */
function searchDirectories({ platform, searchPath }: DiscoveryHost): {
  directories: string[];
  ignored: number;
} {
  const windows = platform === 'win32';
  const entries = (searchPath ?? '')
    .split(windows ? ';' : ':')
    .map((entry) => (windows ? entry.replace(/^"(.*)"$/, '$1') : entry))
    .filter((entry) => entry !== '');
  const directories = entries.filter((entry) =>
    windows ? /^[a-z]:[\\/]/i.test(entry) : posix.isAbsolute(entry),
  );

  return { directories, ignored: entries.length - directories.length };
}

/** File name suffixes to try, in order. */
function suffixes({ platform, pathExt }: DiscoveryHost): string[] {
  if (platform !== 'win32') {
    return [''];
  }
  const extensions = (pathExt ?? '')
    .split(';')
    .filter((extension) => /^\.[^.\\/:]+$/.test(extension))
    .map((extension) => extension.toLowerCase());

  return extensions.length > 0 ? extensions : ['.com', '.exe', '.bat', '.cmd'];
}

/** Classifies a candidate path using metadata only. Nothing is opened or executed. */
function inspect(path: string, platform: NodeJS.Platform): 'file' | 'alias' | undefined {
  try {
    if (!statSync(path).isFile()) {
      return undefined;
    }
    if (platform !== 'win32') {
      accessSync(path, constants.X_OK);
    }
    return 'file';
  } catch (error) {
    // Windows app execution aliases are links that `stat` cannot follow. A broken link, in contrast,
    // fails with ENOENT.
    const unfollowable =
      platform === 'win32' && error instanceof Error && 'code' in error && error.code !== 'ENOENT';
    try {
      return unfollowable && lstatSync(path).isSymbolicLink() ? 'alias' : undefined;
    } catch {
      return undefined;
    }
  }
}

interface Match {
  readonly name: string;
  readonly path: string;
  readonly kind: 'file' | 'alias';
}

/** The first match, trying each command name in all directories before the next name. */
function locate(
  names: readonly string[],
  directories: readonly string[],
  host: DiscoveryHost,
): Match | undefined {
  const paths = host.platform === 'win32' ? win32 : posix;
  const endings = suffixes(host);

  for (const name of names) {
    for (const directory of directories) {
      for (const ending of endings) {
        const path = paths.join(directory, `${name}${ending}`);
        const kind = inspect(path, host.platform);
        if (kind !== undefined) {
          return { name, path, kind };
        }
      }
    }
  }
  return undefined;
}

/** Only the version of the Node.js running EVA is known without executing anything. */
function knownVersion(id: ToolId, path: string): string | null {
  if (id !== 'node') {
    return null;
  }
  try {
    return realpathSync.native(path) === realpathSync.native(process.execPath)
      ? process.versions.node
      : null;
  } catch {
    return null;
  }
}

function matchLimitations(id: ToolId, match: Match, platform: NodeJS.Platform): string[] {
  const limitations: string[] = [];
  if (match.kind === 'alias') {
    limitations.push(
      'Windows app execution alias: its target is unknown and may only offer to install the tool.',
    );
  }
  if (platform === 'win32' && /\.(bat|cmd)$/i.test(match.path)) {
    limitations.push('Batch script, which runs through cmd.exe.');
  }
  if (platform === 'win32' && match.name === 'py') {
    limitations.push('Python launcher: the installed interpreters were not checked.');
  }
  if (platform === 'darwin') {
    if (id === 'gcc') {
      limitations.push('On macOS, gcc is commonly Apple Clang under another name.');
    }
    if (
      ['git', 'python', 'gcc', 'clang'].includes(id) &&
      posix.dirname(match.path) === '/usr/bin'
    ) {
      limitations.push('May be an Apple shim that only offers to install the developer tools.');
    }
  }
  return limitations;
}

function report(
  id: ToolId,
  names: readonly string[],
  directories: readonly string[],
  host: DiscoveryHost,
): ToolReport {
  const missing = (status: ToolStatus, ...limitations: string[]): ToolReport => ({
    id,
    status,
    path: null,
    version: null,
    limitations,
  });

  // Elsewhere, a command named `cl` is something else.
  if (id === 'msvc' && host.platform !== 'win32') {
    return missing('unsupported', 'MSVC only exists on Windows.');
  }

  const match = locate(names, directories, host);
  if (match === undefined) {
    return id === 'msvc'
      ? missing('not_found', 'MSVC is usually on PATH only in a Visual Studio developer shell.')
      : missing('not_found');
  }

  return {
    id,
    status: 'found',
    path: match.path,
    version: knownVersion(id, match.path),
    limitations: matchLimitations(id, match, host.platform),
  };
}

/** Looks for development tools on `PATH` without executing, installing or changing anything. */
export function discoverTools(host: DiscoveryHost): DoctorData {
  const { directories, ignored } = searchDirectories(host);
  const limitations = [
    'Files are matched by name and never executed: a found tool may not work or be trustworthy.',
    'A version is null unless it is known without running the tool.',
  ];
  if (ignored > 0) {
    limitations.push(`Ignored PATH entries that are not local absolute paths: ${String(ignored)}.`);
  }

  return {
    tools: toolCommands(host.platform).map(([id, names]) => report(id, names, directories, host)),
    limitations,
  };
}
