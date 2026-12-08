import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { SUBPROCESS_LIMIT, listTree, makeTempDir, removeTempDirs } from './temp.js';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as {
  version: string;
  bin: { eva: string };
};
/** The compiled file registered as the `eva` executable. */
const bin = fileURLToPath(new URL(manifest.bin.eva, root));

function node(
  args: string[],
  cwd = fileURLToPath(root),
): { status: number | null; stdout: string; stderr: string } {
  const { status, stdout, stderr, error } = spawnSync(process.execPath, args, {
    ...SUBPROCESS_LIMIT,
    cwd,
    encoding: 'utf8',
    // Ask for colors to prove that the output does not depend on it, and plant a fake secret.
    env: { ...process.env, FORCE_COLOR: '1', EVA_TEST_TOKEN: 'do-not-print-me' },
  });
  if (error) throw error;
  return { status, stdout, stderr };
}

const eva = (...args: string[]): ReturnType<typeof node> => node([bin, ...args]);

describe('compiled CLI', () => {
  it('starts with a Node.js shebang terminated by LF', () => {
    expect(readFileSync(bin, 'utf8').startsWith('#!/usr/bin/env node\n')).toBe(true);
  });

  it.each([[[]], [['--help']]])('prints help for %j', (args) => {
    const result = eva(...args);

    expect(result).toMatchObject({ status: 0, stderr: '' });
    expect(result.stdout).toContain('Usage:');
  });

  it.each([[['--version']], [['version']]])('prints the version for %j', (args) => {
    expect(eva(...args)).toEqual({ status: 0, stdout: `${manifest.version}\n`, stderr: '' });
  });

  it('prints exactly one JSON document for version --json', () => {
    expect(eva('version', '--json')).toEqual({
      status: 0,
      stdout: `{"schemaVersion":1,"ok":true,"data":{"name":"eva","version":"${manifest.version}"}}\n`,
      stderr: '',
    });
  });

  it('writes usage errors to stderr and exits with code 2', () => {
    expect(eva('scan')).toEqual({
      status: 2,
      stdout: '',
      stderr: 'eva: Unknown command: "scan"\nRun \'eva --help\' for usage.\n',
    });
  });

  it('does not write raw C1 controls received from the command line', () => {
    expect(eva('\u009b31m')).toEqual({
      status: 2,
      stdout: '',
      stderr: 'eva: Unknown command: "\\u009b31m"\nRun \'eva --help\' for usage.\n',
    });
  });

  it('writes JSON errors to stdout and exits with code 2', () => {
    const result = eva('scan', '--json');

    expect(result).toMatchObject({ status: 2, stderr: '' });
    expect(JSON.parse(result.stdout)).toEqual({
      schemaVersion: 1,
      ok: false,
      error: { code: 'UNKNOWN_COMMAND', message: 'Unknown command: "scan"' },
    });
  });
});

describe('compiled eva config', () => {
  afterEach(removeTempDirs);

  const config = (directory: string, ...args: string[]): ReturnType<typeof node> =>
    node([bin, 'config', ...args], directory);

  it('resolves relative paths against the directory it is started in', () => {
    const directory = makeTempDir();
    const workspace = join(directory, 'my project ü');
    mkdirSync(workspace);
    writeFileSync(join(directory, 'eva.json'), '{"workspace":"my project ü"}');

    const result = config(directory, '--config', 'eva.json', '--json');

    expect(result).toMatchObject({ status: 0, stderr: '' });
    expect(JSON.parse(result.stdout)).toMatchObject({
      schemaVersion: 1,
      ok: true,
      data: {
        environment: { workingDirectory: directory, workspace },
        configFile: join(directory, 'eva.json'),
        sources: { workspace: 'config' },
      },
    });
  });

  it('exits with code 3 when the workspace does not exist', () => {
    const result = config(makeTempDir(), '--cwd', 'missing', '--json');

    expect(result).toMatchObject({ status: 3, stderr: '' });
    expect(JSON.parse(result.stdout)).toMatchObject({
      ok: false,
      error: { code: 'WORKSPACE_NOT_FOUND' },
    });
  });

  it('neither runs workspace code, changes files nor prints environment variables', () => {
    const directory = makeTempDir();
    const code = "require('node:fs').writeFileSync('executed', '');";
    writeFileSync(join(directory, 'eva.config.js'), code);
    writeFileSync(join(directory, 'index.js'), code);
    writeFileSync(join(directory, 'package.json'), '{"scripts":{"prepare":"node index.js"}}');
    const before = listTree(directory);

    const results = [
      config(directory),
      config(directory, '--json'),
      config(directory, '--config', 'eva.config.js'),
    ];

    expect(results.map((result) => result.status)).toEqual([0, 0, 3]);
    expect(JSON.stringify(results)).not.toContain('do-not-print-me');
    expect(listTree(directory)).toEqual(before);
  });
});

describe('special files given as configuration', () => {
  afterEach(removeTempDirs);

  /** Runs with a time limit, so that a read that blocks fails the test instead of hanging it. */
  const load = (path: string): { status: number | null; stdout: string } => {
    const { status, stdout } = spawnSync(
      process.execPath,
      [bin, 'config', '--config', path, '--json'],
      { ...SUBPROCESS_LIMIT, encoding: 'utf8', timeout: 4000 },
    );
    return { status, stdout };
  };
  const rejected = {
    status: 3,
    stdout: expect.stringContaining('"code":"CONFIG_UNREADABLE"') as string,
  };

  // `stat` reports a Windows named pipe as a regular file; only the open handle reveals it.
  it.runIf(process.platform === 'win32')(
    'rejects a silent named pipe without blocking',
    async () => {
      const pipe = `\\\\.\\pipe\\eva-test-${String(process.pid)}`;
      const server = createServer();
      await new Promise<void>((resolve) => server.listen(pipe, resolve));
      try {
        expect(load(pipe)).toEqual(rejected);
      } finally {
        server.close();
      }
    },
  );

  it.skipIf(process.platform === 'win32')('rejects a FIFO without waiting for a writer', () => {
    const fifo = join(makeTempDir(), 'eva.json');
    execFileSync('mkfifo', [fifo], SUBPROCESS_LIMIT);

    expect(load(fifo)).toEqual(rejected);
  });

  it.skipIf(process.platform === 'win32')('rejects an endless device', () => {
    expect(load('/dev/zero')).toEqual(rejected);
  });
});

describe('compiled eva doctor', () => {
  afterEach(removeTempDirs);

  const windows = process.platform === 'win32';
  const commands = ['node', 'npm', 'git', 'rg', 'python', 'python3', 'py', 'rustc', 'cargo'].concat(
    ['cmake', 'gcc', 'clang', 'cl'],
  );
  const script = (path: string): string => (windows ? `${path}.cmd` : path);

  /** Fills a directory with commands that each leave a marker file behind if they are ever run. */
  function installTripwires(directory: string): void {
    const body = windows
      ? '@echo off\r\necho ran> "%~f0.executed"\r\n'
      : '#!/bin/sh\n: > "$0.executed"\n';
    for (const command of commands) {
      writeFileSync(script(join(directory, command)), body, { mode: 0o755 });
    }
  }

  /** Runs with nothing in the environment but what the test chooses. */
  function doctor(cwd: string, PATH: string): { status: number | null; stdout: string } {
    const { status, stdout } = spawnSync(process.execPath, [bin, 'doctor', '--json'], {
      ...SUBPROCESS_LIMIT,
      cwd,
      encoding: 'utf8',
      env: {
        PATH,
        PATHEXT: '.CMD',
        SystemRoot: process.env['SystemRoot'],
        EVA_TEST_TOKEN: 'do-not-print-me',
      },
    });
    return { status, stdout };
  }

  const statuses = (stdout: string): string[] =>
    (JSON.parse(stdout) as { data: { tools: { id: string; status: string }[] } }).data.tools
      .filter((tool) => tool.id !== 'msvc' || windows)
      .map((tool) => tool.status);

  it('finds commands without ever running them', () => {
    const directory = makeTempDir();
    installTripwires(directory);
    const before = listTree(directory);

    const result = doctor(directory, directory);

    expect(result.status).toBe(0);
    expect(new Set(statuses(result.stdout))).toEqual(new Set(['found']));
    expect(result.stdout).not.toContain('do-not-print-me');
    expect(listTree(directory)).toEqual(before);

    // Control: running one of them does leave a marker, so the check above can fail.
    const git = script(join(directory, 'git'));
    execFileSync(windows ? `"${git}"` : git, { ...SUBPROCESS_LIMIT, shell: windows });
    expect(listTree(directory)).toContain(`${script('git')}.executed`);
  });

  it('searches neither the working directory nor relative entries', () => {
    const directory = makeTempDir();
    installTripwires(directory);
    mkdirSync(join(directory, 'bin'));
    installTripwires(join(directory, 'bin'));

    const result = doctor(directory, ['', '.', 'bin', ''].join(delimiter));

    expect(result.status).toBe(0);
    expect(new Set(statuses(result.stdout))).toEqual(new Set(['not_found']));
  });
});

describe('library entrypoint', () => {
  it('produces no output and no exit code when imported', () => {
    const script = "await import('evolve-anything'); console.log(process.exitCode ?? 'unset');";

    expect(node(['--input-type=module', '--eval', script, '--', 'scan'])).toEqual({
      status: 0,
      stdout: 'unset\n',
      stderr: '',
    });
  });
});
