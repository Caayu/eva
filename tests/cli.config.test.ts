import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { run } from '../src/cli/run.js';
import { SCHEMA_VERSION } from '../src/index.js';
import { makeTempDir, removeTempDirs } from './temp.js';

let root: string;

beforeEach(() => {
  root = makeTempDir();
});
afterEach(removeTempDirs);

const environment = (workspace: string): object => ({
  platform: process.platform,
  arch: process.arch,
  nodeVersion: process.versions.node,
  workingDirectory: root,
  workspace,
});

describe('eva config', () => {
  it('prints a readable report', () => {
    expect(run(['config'], root)).toEqual({
      exitCode: 0,
      stderr: '',
      stdout: [
        `Platform:          ${process.platform}`,
        `Architecture:      ${process.arch}`,
        `Node.js:           ${process.versions.node}`,
        `Working directory: ${root}`,
        `Workspace:         ${root}`,
        'Workspace source:  default',
        'Config file:       none',
        '',
      ].join('\n'),
    });
  });

  it.each([
    [['config', '--cwd', 'work', '--config', 'eva.json', '--json']],
    [['--json', '--config=eva.json', '--cwd=work', 'config']],
  ])('prints one JSON response for %j', (args) => {
    mkdirSync(join(root, 'work'));
    writeFileSync(join(root, 'eva.json'), '{}');
    const { exitCode, stdout, stderr } = run(args, root);

    expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: '' });
    expect(stdout.indexOf('\n')).toBe(stdout.length - 1);
    expect(JSON.parse(stdout)).toEqual({
      schemaVersion: SCHEMA_VERSION,
      ok: true,
      data: {
        environment: environment(join(root, 'work')),
        configFile: join(root, 'eva.json'),
        sources: { workspace: 'cli' },
      },
    });
  });

  it('accepts a value starting with a dash when attached to the option', () => {
    mkdirSync(join(root, '-work'));

    expect(run(['config', '--cwd=-work'], root).exitCode).toBe(0);
  });

  it.each([[['config', '--help']], [['config', '--cwd', 'missing', '--help']]])(
    'prints its own help without touching paths for %j',
    (args) => {
      const result = run(args, root);

      expect(result).toMatchObject({ exitCode: 0, stderr: '' });
      expect(result.stdout).toContain('eva config [--cwd <path>] [--config <path>] [--json]');
      expect(result.stdout).toContain('Precedence:');
    },
  );

  it('is listed in the general help', () => {
    expect(run(['--help']).stdout).toContain('config     Print the resolved environment');
  });

  it.each([
    [['config', '--cwd'], 'Option --cwd requires a value'],
    [['config', '--config'], 'Option --config requires a value'],
    [['config', '--cwd='], 'Option --cwd requires a value'],
    [['config', '--cwd', ''], 'Option --cwd requires a value'],
    [['config', '--cwd', '--help'], 'Option --cwd requires a value'],
    [['config', '--cwd', 'a', '--cwd', 'b'], 'Option --cwd was given more than once'],
    [['config', '--config=a', '--config=a'], 'Option --config was given more than once'],
    [['version', '--cwd', 'a'], 'Option --cwd is only supported by the config command'],
    [['--config', 'a'], 'Option --config is only supported by the config command'],
    [['config', 'extra'], 'Unexpected argument: "extra"'],
    [['config', 'version'], 'Unexpected argument: "version"'],
    [['config', '--version'], 'Option --version cannot be combined with a command'],
  ])('rejects %j as invalid usage', (args, message) => {
    expect(run(args, root)).toEqual({
      exitCode: 2,
      stdout: '',
      stderr: `eva: ${message}\nRun 'eva --help' for usage.\n`,
    });
  });

  it.each([
    [['config', '--cwd', '--json']],
    [['config', '--config', '--json']],
    [['config', '--help', '--json']],
  ])('reports the usage error of %j as JSON', (args) => {
    const result = run(args, root);

    expect(result).toMatchObject({ exitCode: 2, stderr: '' });
    expect(JSON.parse(result.stdout)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ARGUMENT' },
    });
  });

  it.each([
    [['--cwd', 'missing'], 'WORKSPACE_NOT_FOUND'],
    [['--cwd', 'bad.json'], 'WORKSPACE_NOT_DIRECTORY'],
    [['--config', 'missing.json'], 'CONFIG_NOT_FOUND'],
    [['--config', '.'], 'CONFIG_UNREADABLE'],
    [['--config', 'bad.json'], 'CONFIG_INVALID'],
  ])('exits with code 3 for %j', (options, code) => {
    writeFileSync(join(root, 'bad.json'), '[]');
    const text = run(['config', ...options], root);
    const json = run(['config', ...options, '--json'], root);

    expect(text).toMatchObject({ exitCode: 3, stdout: '' });
    expect(text.stderr).toMatch(/^eva: [^\n]+\n$/);
    expect(json).toMatchObject({ exitCode: 3, stderr: '' });
    expect(JSON.parse(json.stdout)).toEqual({
      schemaVersion: SCHEMA_VERSION,
      ok: false,
      error: { code, message: text.stderr.slice('eva: '.length, -1) },
    });
  });

  it('escapes control characters in paths without altering the JSON values', () => {
    // C1 control and bidirectional override: valid in file names on every supported platform.
    const hostile = String.fromCharCode(0x9b, 0x202e);
    const name = `a${hostile}b`;
    mkdirSync(join(root, name));

    const text = run(['config', '--cwd', name], root);
    const json = run(['config', '--cwd', name, '--json'], root);
    const missing = run(['config', '--cwd', `${name}-missing`], root);

    expect(text.stdout).toContain('a\\u009b\\u202eb');
    for (const output of [text.stdout, json.stdout, missing.stderr]) {
      expect(output).not.toContain(hostile[0]);
      expect(output).not.toContain(hostile[1]);
    }
    expect(JSON.parse(json.stdout)).toMatchObject({
      data: { environment: { workspace: join(root, name) } },
    });
  });
});
