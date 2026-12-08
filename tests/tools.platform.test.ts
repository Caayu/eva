/**
 * The rules of each platform, checked on any host against a simulated file system. The tests in
 * `tools.test.ts` cover the real one.
 */
import { accessSync, lstatSync, statSync } from 'node:fs';
import type * as fs from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToolId, ToolReport } from '../src/index.js';
import { discoverTools } from '../src/tools.js';

type Entry = 'executable' | 'plain' | 'directory' | 'alias' | 'broken-link';

const files = vi.hoisted(() => new Map<string, string>());
/** Error codes of links that `stat` cannot follow, when not the EACCES of an alias. */
const codes = vi.hoisted(() => new Map<string, string>());

vi.mock('node:fs', async (importOriginal) => {
  const fail = (code: string): never => {
    throw Object.assign(new Error(code), { code });
  };
  return {
    ...(await importOriginal<typeof fs>()),
    statSync: vi.fn((path: string) => {
      const entry = files.get(path);
      if (entry === undefined || entry === 'broken-link') return fail('ENOENT');
      // This is how Node.js fails on a Windows app execution alias.
      if (entry === 'alias') return fail(codes.get(path) ?? 'EACCES');
      return { isFile: () => entry !== 'directory' };
    }),
    accessSync: vi.fn((path: string) => {
      if (files.get(path) !== 'executable') fail('EACCES');
    }),
    lstatSync: vi.fn((path: string) => ({
      isSymbolicLink: () => ['alias', 'broken-link'].includes(files.get(path) ?? ''),
    })),
  };
});

beforeEach(() => {
  files.clear();
  codes.clear();
  vi.clearAllMocks();
});

function present(entries: Record<string, Entry>): void {
  for (const [path, entry] of Object.entries(entries)) {
    files.set(path, entry);
  }
}

function find(
  platform: NodeJS.Platform,
  searchPath: string,
  id: ToolId,
  pathExt?: string,
): ToolReport | undefined {
  return discoverTools({ platform, searchPath, pathExt }).tools.find((tool) => tool.id === id);
}

const probed = (): string[] => vi.mocked(statSync).mock.calls.map(([path]) => String(path));

describe('Linux', () => {
  it('requires an executable regular file', () => {
    present({ '/a/git': 'plain', '/b/git': 'directory', '/c d/git': 'executable' });

    expect(find('linux', '/a:/b:/c d', 'git')?.path).toBe('/c d/git');
  });

  it('adds no extension and ignores PATHEXT', () => {
    present({ '/bin/git.exe': 'executable' });

    expect(find('linux', '/bin', 'git', '.EXE')?.status).toBe('not_found');
  });

  it('never probes relative entries', () => {
    discoverTools({ platform: 'linux', searchPath: ':.:bin:./bin::/bin:', pathExt: undefined });

    expect(probed().every((path) => path.startsWith('/bin/'))).toBe(true);
  });

  it('prefers python3 over python', () => {
    present({ '/a/python': 'executable', '/b/python3': 'executable' });

    expect(find('linux', '/a:/b', 'python')?.path).toBe('/b/python3');
  });

  it('does not look for MSVC', () => {
    present({ '/bin/cl': 'executable' });

    expect(find('linux', '/bin', 'msvc')).toMatchObject({ status: 'unsupported', path: null });
    expect(probed()).not.toContain('/bin/cl');
  });

  it('does not treat an unreadable link as a Windows alias', () => {
    present({ '/bin/git': 'alias' });

    expect(find('linux', '/bin', 'git')?.status).toBe('not_found');
    expect(lstatSync).not.toHaveBeenCalled();
  });
});

describe('macOS', () => {
  it('warns about gcc and the developer tool shims in /usr/bin', () => {
    present({ '/usr/bin/gcc': 'executable', '/opt/bin/git': 'executable' });

    expect(find('darwin', '/usr/bin', 'gcc')?.limitations).toHaveLength(2);
    expect(find('darwin', '/opt/bin', 'git')?.limitations).toEqual([]);
  });
});

describe('Windows', () => {
  const bin = 'C:\\Program Files\\bin';

  it('splits on semicolons and does not require a permission bit', () => {
    present({ [`${bin}\\git.exe`]: 'plain' });

    expect(find('win32', `D:\\other;${bin}`, 'git', '.EXE')?.path).toBe(`${bin}\\git.exe`);
    expect(accessSync).not.toHaveBeenCalled();
  });

  it('touches no network, device, relative or drive-relative entry', () => {
    const searchPath = ['\\\\server\\share', '//server/share', '\\\\?\\C:\\a', '\\tools', 'C:tools']
      .concat(['.', 'bin', '%SystemRoot%', bin])
      .join(';');
    const data = discoverTools({ platform: 'win32', searchPath, pathExt: '.EXE' });

    expect(probed().every((path) => path.startsWith(`${bin}\\`))).toBe(true);
    expect(data.limitations).toContain(
      'Ignored PATH entries that are not local absolute paths: 8.',
    );
  });

  const apps = 'C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps';

  it.each([apps, `${apps}\\Publisher.App_abc123`, apps.toUpperCase()])(
    'reports a probable app execution alias in its place on PATH: %s',
    (aliases) => {
      present({ [`${aliases}\\python.exe`]: 'alias', [`${bin}\\python.exe`]: 'executable' });
      const report = find('win32', `${aliases};${bin}`, 'python', '.EXE');

      expect(report).toMatchObject({
        status: 'found',
        path: `${aliases}\\python.exe`,
        version: null,
      });
      expect(report?.limitations).toEqual([
        expect.stringContaining('Probably a Windows app execution alias'),
      ]);
    },
  );

  it.each([
    ['outside the alias directory', 'C:\\Apps', 'EACCES'],
    ['in a directory that only resembles it', 'C:\\Microsoft\\WindowsAppsBackup', 'EACCES'],
    ['failing with another error', apps, 'ELOOP'],
    ['failing with an unknown error', apps, 'UNKNOWN'],
  ])('does not call a link an alias when %s', (_case, directory, code) => {
    present({ [`${directory}\\git.exe`]: 'alias' });
    codes.set(`${directory}\\git.exe`, code);

    const missing = find('win32', directory, 'git', '.EXE');
    expect(missing).toMatchObject({
      status: 'not_found',
      path: null,
      limitations: [expect.stringContaining('could not be followed')],
    });
    expect(JSON.stringify(missing)).not.toContain('alias');

    present({ [`${bin}\\git.exe`]: 'executable' });

    expect(find('win32', `${directory};${bin}`, 'git', '.EXE')).toMatchObject({
      status: 'found',
      path: `${bin}\\git.exe`,
      limitations: [expect.stringContaining('could not be followed')],
    });
  });

  it('counts empty entries among the ignored ones', () => {
    const data = discoverTools({
      platform: 'win32',
      searchPath: `;${bin};;"";`,
      pathExt: '.EXE',
    });

    expect(data.limitations).toContain(
      'Ignored PATH entries that are not local absolute paths: 4.',
    );
  });

  it('skips broken links', () => {
    present({ [`${bin}\\git.exe`]: 'broken-link' });

    expect(find('win32', bin, 'git', '.EXE')?.status).toBe('not_found');
  });

  it('prefers python, then the launcher, then python3', () => {
    present({ [`${bin}\\python3.exe`]: 'executable', [`${bin}\\py.exe`]: 'executable' });

    expect(find('win32', bin, 'python', '.EXE')).toMatchObject({
      path: `${bin}\\py.exe`,
      limitations: [expect.stringContaining('Python launcher')],
    });
  });

  it('finds MSVC by its compiler, or explains where it usually is', () => {
    expect(find('win32', bin, 'msvc', '.EXE')?.limitations).toEqual([
      expect.stringContaining('developer shell'),
    ]);

    present({ [`${bin}\\cl.exe`]: 'executable' });

    expect(find('win32', bin, 'msvc', '.EXE')?.status).toBe('found');
  });
});
