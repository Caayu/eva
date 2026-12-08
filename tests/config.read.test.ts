import { execFileSync } from 'node:child_process';
import {
  closeSync,
  fstatSync,
  mkdirSync,
  openSync,
  readSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import type * as fs from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_CONFIG_BYTES, resolveConfiguration } from '../src/config.js';
import { SUBPROCESS_LIMIT, makeTempDir, removeTempDirs } from './temp.js';

// Pass-through spies, so that tests can change what happens between the file system calls.
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof fs>();
  return {
    ...actual,
    closeSync: vi.fn(actual.closeSync),
    fstatSync: vi.fn(actual.fstatSync),
    openSync: vi.fn(actual.openSync),
    readSync: vi.fn(actual.readSync),
    statSync: vi.fn(actual.statSync),
  };
});

const actual = await vi.importActual<typeof fs>('node:fs');

let root: string;

beforeEach(() => {
  root = makeTempDir();
  // Also restores the pass-through implementations.
  vi.resetAllMocks();
});
afterEach(removeTempDirs);

const load = (): unknown => resolveConfiguration({ config: 'eva.json' }, root);
const write = (content: string): void => {
  writeFileSync(join(root, 'eva.json'), content);
};
/** A valid configuration padded to an exact number of bytes. */
const sized = (bytes: number): string => `{}${' '.repeat(bytes - 2)}`;

/** Makes the next `statSync` describe an empty regular file, whatever is really there. */
function pretendSmallFileOnce(): void {
  const decoy = join(root, 'decoy');
  writeFileSync(decoy, '');
  const stats = actual.statSync(decoy);
  vi.mocked(statSync).mockReturnValueOnce(stats);
}

const bytesRead = (): number =>
  vi.mocked(readSync).mock.results.reduce((total, result) => total + Number(result.value), 0);

function expectDescriptorsClosed(): void {
  const opened = vi.mocked(openSync).mock.results.map((result) => result.value as number);

  expect(opened).toHaveLength(1);
  expect(vi.mocked(closeSync).mock.calls.map(([descriptor]) => descriptor)).toEqual(opened);
}

describe('bounded reading', () => {
  it('accepts a file of exactly the limit', () => {
    write(sized(MAX_CONFIG_BYTES));

    expect(load).not.toThrow();
    expectDescriptorsClosed();
  });

  it('rejects one byte more', () => {
    write(sized(MAX_CONFIG_BYTES + 1));

    expect(load).toThrow('is larger than');
    expectDescriptorsClosed();
  });

  it('stays bounded when the file grows after its size was checked', () => {
    write(sized(MAX_CONFIG_BYTES * 20));
    pretendSmallFileOnce();
    // The descriptor check also sees the old, small size.
    vi.mocked(fstatSync).mockReturnValueOnce(actual.statSync(join(root, 'decoy')));

    expect(load).toThrow('is larger than');
    expect(bytesRead()).toBe(MAX_CONFIG_BYTES + 1);
    expectDescriptorsClosed();
  });

  it('reads the whole file when the system returns it in pieces', () => {
    write('{"workspace":"."}');
    const threeBytesAtMost = (
      descriptor: number,
      buffer: NodeJS.ArrayBufferView,
      offset: number,
      length: number,
      position: null,
    ): number => actual.readSync(descriptor, buffer, offset, Math.min(length, 3), position);
    vi.mocked(readSync).mockImplementation(threeBytesAtMost as typeof readSync);

    expect(load).not.toThrow();
    expect(vi.mocked(readSync).mock.calls.length).toBeGreaterThan(5);
  });
});

describe('descriptor checks', () => {
  it('rejects a directory that replaced the file after the first check', () => {
    mkdirSync(join(root, 'eva.json'));
    pretendSmallFileOnce();

    expect(load).toThrow('Configuration path is not a file');
    expect(readSync).not.toHaveBeenCalled();
    expectDescriptorsClosed();
  });

  // Windows has no FIFOs in the file system; its named pipes are covered by the CLI tests.
  it.skipIf(process.platform === 'win32')('does not block on a FIFO that replaced the file', () => {
    execFileSync('mkfifo', [join(root, 'eva.json')], SUBPROCESS_LIMIT);
    pretendSmallFileOnce();

    expect(load).toThrow('Configuration path is not a file');
    expectDescriptorsClosed();
  });

  it('reports a file removed after the first check', () => {
    pretendSmallFileOnce();

    expect(load).toThrow(expect.objectContaining({ code: 'CONFIG_NOT_FOUND' }) as Error);
  });

  it.each(['{', '{}'])('closes the descriptor after reading %j', (content) => {
    write(content);

    try {
      load();
    } catch {
      // The outcome is irrelevant here.
    }

    expectDescriptorsClosed();
  });

  it('closes the descriptor when reading fails', () => {
    write('{}');
    vi.mocked(readSync).mockImplementationOnce(() => {
      throw Object.assign(new Error('read failed'), { code: 'EIO', syscall: 'read' });
    });

    expect(load).toThrow(expect.objectContaining({ code: 'CONFIG_UNREADABLE' }) as Error);
    expectDescriptorsClosed();
  });
});
