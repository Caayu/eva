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
  // Empty entries are entries too, and are counted when ignored. An unset or empty `PATH` has none.
  const entries = searchPath
    ? searchPath
        .split(windows ? ';' : ':')
        .map((entry) => (windows ? entry.replace(/^"(.*)"$/, '$1') : entry))
    : [];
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

/** The per-user directory of Windows app execution aliases, or a package directory inside it. */
const ALIAS_DIRECTORY = /\\microsoft\\windowsapps\\([^\\]+\\)?[^\\]+$/i;

function isLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * Classifies a candidate path using metadata only. Nothing is opened or executed. A `link` is a
 * Windows link that cannot be followed and that nothing else identifies.
 */
function inspect(path: string, platform: NodeJS.Platform): 'file' | 'alias' | 'link' | undefined {
  try {
    if (!statSync(path).isFile()) {
      return undefined;
    }
    if (platform !== 'win32') {
      accessSync(path, constants.X_OK);
    }
    return 'file';
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    // A broken link fails with ENOENT.
    if (platform !== 'win32' || code === 'ENOENT' || !isLink(path)) {
      return undefined;
    }
    // Node.js cannot tell an app execution alias from another link. Failing with EACCES inside the
    // directory that holds the aliases is the evidence available.
    return code === 'EACCES' && ALIAS_DIRECTORY.test(path) ? 'alias' : 'link';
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
): { match: Match | undefined; skippedLink: boolean } {
  const paths = host.platform === 'win32' ? win32 : posix;
  const endings = suffixes(host);
  let skippedLink = false;

  for (const name of names) {
    for (const directory of directories) {
      for (const ending of endings) {
        const path = paths.join(directory, `${name}${ending}`);
        const kind = inspect(path, host.platform);
        if (kind === 'link') {
          skippedLink = true;
        } else if (kind !== undefined) {
          return { match: { name, path, kind }, skippedLink };
        }
      }
    }
  }
  return { match: undefined, skippedLink };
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
      'Probably a Windows app execution alias: its target is unverified and may only offer to install the tool.',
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

  const { match, skippedLink } = locate(names, directories, host);
  const skipped = skippedLink
    ? ['Skipped a link on PATH that could not be followed: its target is unknown.']
    : [];
  if (match === undefined) {
    return id === 'msvc'
      ? missing(
          'not_found',
          ...skipped,
          'MSVC is usually on PATH only in a Visual Studio developer shell.',
        )
      : missing('not_found', ...skipped);
  }

  return {
    id,
    status: 'found',
    path: match.path,
    version: knownVersion(id, match.path),
    limitations: [...skipped, ...matchLimitations(id, match, host.platform)],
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
