import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { run } from '../src/cli/run.js';
import { SCHEMA_VERSION } from '../src/index.js';
import type { CliResponse, DoctorData } from '../src/index.js';
import { makeTempDir, removeTempDirs } from './temp.js';

const windows = process.platform === 'win32';

let root: string;

beforeEach(() => {
  root = makeTempDir();
});
afterEach(removeTempDirs);

function install(directory: string, command: string): string {
  mkdirSync(directory, { recursive: true });
  const path = join(directory, windows ? `${command}.exe` : command);
  writeFileSync(path, '', { mode: 0o755 });
  return path;
}

const doctor = (args: string[], PATH: string): ReturnType<typeof run> =>
  run(args, root, { PATH, PATHEXT: '.EXE' });

describe('eva doctor', () => {
  it('prints one JSON response with the documented fields', () => {
    const git = install(root, 'git');
    const { exitCode, stdout, stderr } = doctor(['doctor', '--json'], root);

    expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: '' });
    expect(stdout.indexOf('\n')).toBe(stdout.length - 1);

    const response = JSON.parse(stdout) as CliResponse<DoctorData>;
    if (!response.ok) {
      throw new Error(response.error.message);
    }
    expect(response.schemaVersion).toBe(SCHEMA_VERSION);
    expect(Object.keys(response.data)).toEqual(['tools', 'limitations']);
    expect(response.data.tools).toHaveLength(11);
    for (const tool of response.data.tools) {
      expect(Object.keys(tool)).toEqual(['id', 'status', 'path', 'version', 'limitations']);
    }
    expect(response.data.tools[2]).toEqual({
      id: 'git',
      status: 'found',
      path: git,
      version: null,
      limitations: [],
    });
  });

  it('prints a table followed by notes', () => {
    const git = install(root, 'git');
    const { stdout } = doctor(['doctor'], root);

    expect(stdout).toMatch(/^TOOL +STATUS +VERSION +PATH\n/);
    expect(stdout).toContain(`\ngit      found        -         ${git}\n`);
    expect(stdout).toContain('\nripgrep  not found    -         -\n');
    expect(stdout).toContain('\nNotes:\n- ');
    expect(stdout.endsWith('\n')).toBe(true);
  });

  it.each([[['doctor']], [['doctor', '--json']]])('succeeds when no tool is found (%j)', (args) => {
    expect(doctor(args, '')).toMatchObject({ exitCode: 0, stderr: '' });
  });

  it('does not depend on the working directory', () => {
    expect(run(['doctor'], join(root, 'missing'), { PATH: '' }).exitCode).toBe(0);
  });

  it('reads no environment variable besides PATH and PATHEXT', () => {
    const read = new Set<string>();
    const environment = new Proxy<NodeJS.ProcessEnv>(
      { PATH: root, SECRET_TOKEN: 'do-not-print-me' },
      {
        get(target, name) {
          read.add(String(name));
          return target[String(name)];
        },
      },
    );

    const result = run(['doctor', '--json'], root, environment);

    expect([...read].sort()).toEqual(['PATH', 'PATHEXT']);
    expect(result.stdout).not.toContain('do-not-print-me');
  });

  it('escapes control characters in paths without altering the JSON values', () => {
    const hostile = String.fromCharCode(0x9b, 0x202e);
    const git = install(join(root, `a${hostile}b`), 'git');
    const searchPath = join(root, `a${hostile}b`);

    const text = doctor(['doctor'], searchPath);
    const json = doctor(['doctor', '--json'], searchPath);

    expect(text.stdout).toContain('a\\u009b\\u202eb');
    for (const output of [text.stdout, json.stdout]) {
      expect(output).not.toContain(hostile[0]);
      expect(output).not.toContain(hostile[1]);
    }
    expect(JSON.parse(json.stdout)).toMatchObject({
      data: { tools: expect.arrayContaining([expect.objectContaining({ path: git })]) as object },
    });
  });

  it('prints its own help without searching', () => {
    const untouchable = new Proxy<NodeJS.ProcessEnv>(
      {},
      {
        get() {
          throw new Error('The environment must not be read for --help');
        },
      },
    );
    const result = run(['doctor', '--help'], root, untouchable);

    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
    expect(result.stdout).toContain('eva doctor [--json]');
    expect(result.stdout).toContain('Nothing is executed or installed');
  });

  it('is listed in the general help', () => {
    expect(run(['--help']).stdout).toContain('doctor     Report which development tools');
  });

  it.each([
    [['doctor', 'extra'], 'Unexpected argument: "extra"'],
    [['doctor', '--cwd', 'x'], 'Option --cwd is only supported by the config command'],
    [['doctor', '--config', 'x'], 'Option --config is only supported by the config command'],
    [['doctor', '--version'], 'Option --version cannot be combined with a command'],
    [['doctor', '--fix'], 'Unknown option: "--fix"'],
  ])('rejects %j as invalid usage', (args, message) => {
    expect(doctor(args, '')).toEqual({
      exitCode: 2,
      stdout: '',
      stderr: `eva: ${message}\nRun 'eva --help' for usage.\n`,
    });
  });

  it('reports usage errors as JSON', () => {
    const result = doctor(['doctor', '--help', '--json'], '');

    expect(result).toMatchObject({ exitCode: 2, stderr: '' });
    expect(JSON.parse(result.stdout)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ARGUMENT' },
    });
  });
});
