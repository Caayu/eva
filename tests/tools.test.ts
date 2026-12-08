/** Discovery on the real file system of the platform running the tests, with a controlled `PATH`. */
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DoctorData, ToolId, ToolReport } from '../src/index.js';
import { discoverTools } from '../src/tools.js';
import { canDenyRead, listTree, makeTempDir, removeTempDirs } from './temp.js';

const windows = process.platform === 'win32';
const python = windows ? 'python' : 'python3';
const fallbackPython = windows ? 'py' : 'python';
const COMMANDS = ['node', 'npm', 'git', 'rg', python, 'rustc', 'cargo', 'cmake', 'gcc', 'clang'];
const IDS: ToolId[] = [
  'node',
  'npm',
  'git',
  'ripgrep',
  'python',
  'rust',
  'cargo',
  'cmake',
  'gcc',
  'clang',
  'msvc',
];

let root: string;

beforeEach(() => {
  root = makeTempDir();
});
afterEach(removeTempDirs);

function directory(name: string): string {
  const path = join(root, name);
  mkdirSync(path, { recursive: true });
  return path;
}

/** Creates a file that the current platform considers executable. */
function install(where: string, command: string, extension = windows ? '.exe' : ''): string {
  const path = join(where, `${command}${extension}`);
  writeFileSync(path, 'not a real program', { mode: 0o755 });
  return path;
}

const discover = (searchPath: string | undefined, pathExt?: string): DoctorData =>
  discoverTools({ platform: process.platform, searchPath, pathExt });

function tool(data: DoctorData, id: ToolId): ToolReport {
  const found = data.tools.find((report) => report.id === id);
  if (found === undefined) {
    throw new Error(`No report for ${id}`);
  }
  return found;
}

describe('presence', () => {
  it('reports every tool once, in a fixed order', () => {
    expect(discover('').tools.map((report) => report.id)).toEqual(IDS);
  });

  it('finds installed tools, in directories with spaces and Unicode', () => {
    const bin = directory('ferramentas locais 日本 😀');
    for (const command of [...COMMANDS, 'cl']) {
      install(bin, command);
    }
    const data = discover(bin);

    for (const id of IDS.filter((id) => id !== 'msvc')) {
      expect(tool(data, id)).toMatchObject({ status: 'found', version: null });
      expect(dirname(tool(data, id).path ?? '')).toBe(bin);
    }
    expect(tool(data, 'msvc').status).toBe(windows ? 'found' : 'unsupported');
  });

  it.each([[undefined], ['']])('finds nothing when PATH is %j', (searchPath) => {
    for (const report of discover(searchPath).tools) {
      expect(report).toMatchObject({ path: null, version: null });
      expect(report.status).toBe(report.id === 'msvc' && !windows ? 'unsupported' : 'not_found');
    }
  });

  it('skips missing directories and directories named like a command', () => {
    const decoy = directory('decoy');
    directory(`decoy/git${windows ? '.exe' : ''}`);
    const git = install(directory('real'), 'git');

    const searchPath = [join(root, 'missing'), decoy, dirname(git)].join(delimiter);

    expect(tool(discover(searchPath), 'git').path).toBe(git);
  });

  it('changes nothing on disk', () => {
    install(directory('bin'), 'git');
    const before = listTree(root);

    discover(join(root, 'bin'));

    expect(listTree(root)).toEqual(before);
  });
});

describe('precedence', () => {
  it('follows the order of PATH', () => {
    const first = install(directory('first'), 'git');
    const second = install(directory('second'), 'git');

    expect(tool(discover([dirname(first), dirname(second)].join(delimiter)), 'git').path).toBe(
      first,
    );
    expect(tool(discover([dirname(second), dirname(first)].join(delimiter)), 'git').path).toBe(
      second,
    );
  });

  it('prefers the main command name over an earlier fallback name', () => {
    const fallback = install(directory('first'), fallbackPython);
    const preferred = install(directory('second'), python);
    const searchPath = [dirname(fallback), dirname(preferred)].join(delimiter);

    expect(tool(discover(searchPath), 'python').path).toBe(preferred);
    expect(tool(discover(dirname(fallback)), 'python').path).toBe(fallback);
  });
});

describe('ignored entries', () => {
  const ignored = (count: number): string =>
    `Ignored PATH entries that are not local absolute paths: ${String(count)}.`;

  it('counts empty and relative entries', () => {
    const searchPath = ['', 'bin', '.', '', root, ''].join(delimiter);

    expect(discover(searchPath).limitations).toContain(ignored(5));
    expect(discover(delimiter).limitations).toContain(ignored(2));
  });

  it.each([[undefined], ['']])('has no entry to ignore when PATH is %j', (searchPath) => {
    expect(discover(searchPath).limitations).toHaveLength(2);
    expect(discover(root).limitations).toHaveLength(2);
  });
});

describe('versions', () => {
  it('reports the version of the Node.js that is running', () => {
    expect(tool(discover(dirname(process.execPath)), 'node')).toMatchObject({
      status: 'found',
      version: process.versions.node,
    });
  });

  it('reports no version for any other node', () => {
    const node = install(directory('bin'), 'node');

    expect(tool(discover(dirname(node)), 'node')).toMatchObject({ path: node, version: null });
  });
});

describe.runIf(windows)('Windows extensions', () => {
  it.each(['.com', '.exe', '.bat', '.cmd'])('finds %s files by default', (extension) => {
    const git = install(directory('bin'), 'git', extension);

    for (const pathExt of [undefined, '', 'nonsense;;.']) {
      expect(tool(discover(dirname(git), pathExt), 'git').path).toBe(git);
    }
  });

  it('follows the order of PATHEXT and marks batch scripts', () => {
    const bin = directory('bin');
    const exe = install(bin, 'git', '.exe');
    const cmd = install(bin, 'git', '.cmd');

    expect(tool(discover(bin, '.EXE;.CMD'), 'git')).toMatchObject({ path: exe, limitations: [] });
    expect(tool(discover(bin, '.CMD;.EXE'), 'git')).toMatchObject({
      path: cmd,
      limitations: ['Batch script, which runs through cmd.exe.'],
    });
  });

  it('ignores unlisted extensions and files without one', () => {
    const bin = directory('bin');
    install(bin, 'git', '.cmd');
    install(bin, 'git', '');

    expect(tool(discover(bin, '.EXE'), 'git').status).toBe('not_found');
  });

  it('accepts quoted PATH entries', () => {
    const git = install(directory('with space'), 'git');

    expect(tool(discover(`"${dirname(git)}";`), 'git').path).toBe(git);
  });
});

/** An app execution alias of this machine, if it has any. They cannot be created by a test. */
function realAlias(): string | undefined {
  const aliases = join(process.env['LOCALAPPDATA'] ?? '', 'Microsoft', 'WindowsApps');
  if (!windows || !existsSync(aliases)) {
    return undefined;
  }
  return readdirSync(aliases)
    .filter((name) => name.endsWith('.exe'))
    .map((name) => join(aliases, name))
    .find((path) => lstatSync(path).isSymbolicLink());
}

describe('Windows app execution aliases', () => {
  const alias = realAlias();

  // The evidence that discovery requires, checked against the real thing.
  it.skipIf(alias === undefined)('are links that stat is denied', () => {
    expect(() => statSync(alias ?? '')).toThrow(expect.objectContaining({ code: 'EACCES' }));
  });
});

describe.skipIf(windows)('POSIX permissions', () => {
  it('skips files without execute permission', () => {
    const plain = install(directory('first'), 'git');
    chmodSync(plain, 0o644);
    const git = install(directory('second'), 'git');

    expect(tool(discover(dirname(plain)), 'git').status).toBe('not_found');
    expect(tool(discover([dirname(plain), dirname(git)].join(delimiter)), 'git').path).toBe(git);
  });

  it('follows symbolic links, reporting the path on PATH', () => {
    const target = install(directory('store'), 'git-2');
    const bin = directory('bin');
    symlinkSync(target, join(bin, 'git'));
    symlinkSync(join(root, 'missing'), join(bin, 'cmake'));
    const data = discover(bin);

    expect(tool(data, 'git').path).toBe(join(bin, 'git'));
    expect(tool(data, 'cmake').status).toBe('not_found');
  });

  it.skipIf(!canDenyRead)('skips directories that cannot be entered', () => {
    const bin = directory('closed');
    install(bin, 'git');
    chmodSync(bin, 0o600);
    try {
      expect(tool(discover(bin), 'git').status).toBe('not_found');
    } finally {
      chmodSync(bin, 0o755);
    }
  });
});
