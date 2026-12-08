import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_CONFIG_BYTES, resolveConfiguration } from '../src/config.js';
import type { ConfigOptions } from '../src/config.js';
import type { ErrorCode } from '../src/index.js';
import { canDenyRead, denyRead, listTree, makeTempDir, removeTempDirs } from './temp.js';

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

function file(name: string, content: string | Uint8Array): string {
  const path = join(root, name);
  writeFileSync(path, content);
  return path;
}

function failure(options: ConfigOptions): { code: ErrorCode; message: string } {
  try {
    resolveConfiguration(options, root);
  } catch (error) {
    return error as { code: ErrorCode; message: string };
  }
  throw new Error('Expected the configuration to be rejected');
}

describe('defaults', () => {
  it('describes the running process and uses the working directory as workspace', () => {
    expect(resolveConfiguration({}, root)).toEqual({
      environment: {
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.versions.node,
        workingDirectory: root,
        workspace: root,
      },
      configFile: null,
      sources: { workspace: 'default' },
    });
  });

  it('does not load any file that was not requested', () => {
    for (const name of ['eva.json', 'eva.config.json', '.evarc', 'package.json']) {
      file(name, 'not even JSON');
    }

    expect(resolveConfiguration({}, root).configFile).toBeNull();
  });

  it('creates nothing', () => {
    directory('work');
    file('eva.json', '{"workspace":"work"}');
    const before = listTree(root);

    resolveConfiguration({ config: 'eva.json' }, root);
    failure({ cwd: 'missing' });
    failure({ config: 'missing.json' });

    expect(listTree(root)).toEqual(before);
  });
});

describe('path resolution', () => {
  it.each(['plain', 'with space', 'acentuação', '日本語 😀', '-leading-dash'])(
    'resolves the relative workspace %j',
    (name) => {
      const path = directory(name);

      expect(resolveConfiguration({ cwd: name }, root).environment.workspace).toBe(path);
    },
  );

  it('normalizes dot segments and trailing separators', () => {
    const path = directory('a');
    directory('b');

    expect(resolveConfiguration({ cwd: `b/../a/.${sep}` }, root).environment.workspace).toBe(path);
  });

  it('keeps absolute paths regardless of the working directory', () => {
    const workspace = directory('a');
    const elsewhere = directory('b');

    expect(resolveConfiguration({ cwd: workspace }, elsewhere).environment).toMatchObject({
      workingDirectory: elsewhere,
      workspace,
    });
  });

  it('resolves --config against the working directory, not against --cwd', () => {
    directory('work');
    const config = file('eva.json', '{}');

    expect(resolveConfiguration({ cwd: 'work', config: 'eva.json' }, root).configFile).toBe(config);
  });

  it('resolves paths in the file against the directory of the file', () => {
    const workspace = directory('settings dir/ünïcode');
    file('settings dir/eva.json', '{"workspace":"ünïcode"}');
    const elsewhere = directory('elsewhere');
    const config = relative(elsewhere, join(root, 'settings dir', 'eva.json'));

    expect(resolveConfiguration({ config }, elsewhere).environment.workspace).toBe(workspace);
  });

  it('accepts an absolute workspace in the file', () => {
    const workspace = directory('work');
    file('eva.json', JSON.stringify({ workspace }));

    expect(resolveConfiguration({ config: 'eva.json' }, root).environment.workspace).toBe(
      workspace,
    );
  });
});

describe('precedence', () => {
  beforeEach(() => {
    directory('from-cli');
    directory('from-config');
    file('eva.json', '{"workspace":"from-config"}');
  });

  it.each([
    [{ cwd: 'from-cli', config: 'eva.json' }, 'from-cli', 'cli'],
    [{ config: 'eva.json' }, 'from-config', 'config'],
    [{ cwd: 'from-cli' }, 'from-cli', 'cli'],
  ])('resolves %j', (options, name, source) => {
    const result = resolveConfiguration(options, root);

    expect(result.environment.workspace).toBe(join(root, name));
    expect(result.sources.workspace).toBe(source);
  });

  it('falls back to the default when the file sets nothing', () => {
    file('empty.json', '{}');

    expect(resolveConfiguration({ config: 'empty.json' }, root).sources.workspace).toBe('default');
  });

  it('does not check an overridden workspace on disk', () => {
    file('stale.json', '{"workspace":"missing"}');

    expect(
      resolveConfiguration({ cwd: 'from-cli', config: 'stale.json' }, root).sources.workspace,
    ).toBe('cli');
  });

  it('validates a requested file even when it is overridden', () => {
    file('broken.json', '{');

    expect(failure({ cwd: 'from-cli', config: 'broken.json' }).code).toBe('CONFIG_INVALID');
  });
});

describe('configuration file', () => {
  it('accepts a UTF-8 byte order mark', () => {
    file('eva.json', Buffer.from([0xef, 0xbb, 0xbf, ...Buffer.from('{"workspace":"."}')]));

    expect(resolveConfiguration({ config: 'eva.json' }, root).sources.workspace).toBe('config');
  });

  it.each([
    ['', 'is not valid JSON'],
    ['{', 'is not valid JSON'],
    ['{"workspace":".",}', 'is not valid JSON'],
    ['// comment\n{}', 'is not valid JSON'],
    ['[]', 'must contain a JSON object'],
    ['null', 'must contain a JSON object'],
    ['"."', 'must contain a JSON object'],
    ['{"workspaces":"."}', 'has an unknown field: "workspaces"'],
    ['{"workspace":".","extra":1}', 'has an unknown field: "extra"'],
    ['{"__proto__":{}}', 'has an unknown field: "__proto__"'],
    ['{"workspace":1}', 'has an invalid "workspace"'],
    ['{"workspace":null}', 'has an invalid "workspace"'],
    ['{"workspace":["."]}', 'has an invalid "workspace"'],
    ['{"workspace":""}', 'has an invalid "workspace"'],
    ['{"workspace":"a\\u0000b"}', 'has an invalid "workspace"'],
  ])('rejects %j', (content, reason) => {
    const path = file('eva.json', content);
    const error = failure({ config: 'eva.json' });

    expect(error.code).toBe('CONFIG_INVALID');
    expect(error.message).toContain(`"${path}" ${reason}`);
  });

  it('rejects bytes that are not UTF-8', () => {
    file('eva.json', Buffer.from('{"workspace":"."}', 'utf16le'));
    file('latin1.json', Buffer.from('{"workspace":"é"}', 'latin1'));

    expect(failure({ config: 'eva.json' }).code).toBe('CONFIG_INVALID');
    expect(failure({ config: 'latin1.json' }).message).toContain('is not valid UTF-8');
  });

  it('rejects oversized files', () => {
    file('eva.json', `{}${' '.repeat(MAX_CONFIG_BYTES)}`);

    expect(failure({ config: 'eva.json' }).message).toContain('is larger than');
  });

  it.each(['TOKEN=hunter2', '{"workspace":"." "hunter2"}', '{"token":"hunter2"}'])(
    'does not echo file contents for %j',
    (content) => {
      file('eva.json', content);

      expect(failure({ config: 'eva.json' }).message).not.toContain('hunter2');
    },
  );

  it('escapes control characters in field names', () => {
    const csi = String.fromCharCode(0x9b);
    file('eva.json', JSON.stringify({ [`a${csi}`]: 1 }));
    const { message } = failure({ config: 'eva.json' });

    expect(message).not.toContain(csi);
    expect(message).toContain('"a\\u009b"');
  });

  it('reports a missing file', () => {
    expect(failure({ config: 'missing.json' })).toMatchObject({
      code: 'CONFIG_NOT_FOUND',
      message: `Cannot find configuration file "${join(root, 'missing.json')}"`,
    });
  });

  it('reports a directory given as the file', () => {
    directory('eva.json');

    expect(failure({ config: 'eva.json' }).code).toBe('CONFIG_UNREADABLE');
  });

  it.skipIf(!canDenyRead)('reports a file without read permission', () => {
    const restore = denyRead(file('eva.json', '{}'));
    try {
      expect(failure({ config: 'eva.json' })).toMatchObject({
        code: 'CONFIG_UNREADABLE',
        message: expect.stringContaining('permission denied') as string,
      });
    } finally {
      restore();
    }
  });
});

describe('workspace', () => {
  it('reports a missing directory', () => {
    expect(failure({ cwd: 'missing' })).toMatchObject({
      code: 'WORKSPACE_NOT_FOUND',
      message: `Cannot find workspace "${join(root, 'missing')}"`,
    });
  });

  it('reports a missing directory named by the file', () => {
    file('eva.json', '{"workspace":"missing"}');

    expect(failure({ config: 'eva.json' }).code).toBe('WORKSPACE_NOT_FOUND');
  });

  it('reports a file given as the workspace', () => {
    file('notes.txt', '');

    expect(failure({ cwd: 'notes.txt' }).code).toBe('WORKSPACE_NOT_DIRECTORY');
  });

  it('reports a path that goes through a file', () => {
    file('notes.txt', '');

    expect(failure({ cwd: 'notes.txt/child' }).code).toBe('WORKSPACE_NOT_FOUND');
  });

  it.skipIf(!canDenyRead)('reports a directory without read permission', () => {
    const restore = denyRead(directory('private'));
    try {
      expect(failure({ cwd: 'private' })).toMatchObject({
        code: 'WORKSPACE_UNREADABLE',
        message: expect.stringContaining('permission denied') as string,
      });
    } finally {
      restore();
    }
  });
});
