import { describe, expect, it } from 'vitest';
import { run } from '../src/cli/run.js';
import { SCHEMA_VERSION, VERSION } from '../src/index.js';

describe('run', () => {
  it.each([[[]], [['--help']], [['version', '--help']], [['--help', '--version']]])(
    'prints help for %j',
    (args) => {
      const result = run(args);

      expect(result).toMatchObject({ exitCode: 0, stderr: '' });
      expect(result.stdout).toContain('Usage:');
    },
  );

  it.each([[['--version']], [['version']]])('prints the version for %j', (args) => {
    expect(run(args)).toEqual({ exitCode: 0, stdout: `${VERSION}\n`, stderr: '' });
  });

  it.each([[['version', '--json']], [['--json', 'version']]])(
    'prints a JSON success response for %j',
    (args) => {
      const result = run(args);

      expect(result).toMatchObject({ exitCode: 0, stderr: '' });
      expect(JSON.parse(result.stdout)).toEqual({
        schemaVersion: SCHEMA_VERSION,
        ok: true,
        data: { name: 'eva', version: VERSION },
      });
    },
  );

  it.each([
    [['scan'], 'Unknown command: "scan"'],
    [['help'], 'Unknown command: "help"'],
    [[''], 'Unknown command: ""'],
    [['--verbose'], 'Unknown option: "--verbose"'],
    [['--path=secret'], 'Unknown option: "--path"'],
    [['-h'], 'Unknown option: "-h"'],
    [['-abc'], 'Unknown option: "-abc"'],
    [['--__proto__'], 'Unknown option: "--__proto__"'],
    [['--help=yes'], 'Option --help does not take a value'],
    [['version', '--json=false'], 'Option --json does not take a value'],
    [['version', 'extra'], 'Unexpected argument: "extra"'],
    [['version', 'version'], 'Unexpected argument: "version"'],
    [['version', '--', '--json'], 'Unexpected argument: "--json"'],
    [['version', '--version'], 'Option --version cannot be combined with a command'],
    [['scan', '--verbose'], 'Unknown command: "scan"'],
  ])('rejects %j on stderr', (args, message) => {
    expect(run(args)).toEqual({
      exitCode: 2,
      stdout: '',
      stderr: `eva: ${message}\nRun 'eva --help' for usage.\n`,
    });
  });

  it.each([
    [['scan', '--json'], 'UNKNOWN_COMMAND'],
    [['--json', 'scan'], 'UNKNOWN_COMMAND'],
    [['version', '--json', '--verbose'], 'UNKNOWN_OPTION'],
    [['version', 'extra', '--json'], 'INVALID_ARGUMENT'],
    [['--json'], 'INVALID_ARGUMENT'],
    [['--version', '--json'], 'INVALID_ARGUMENT'],
    [['--help', '--json'], 'INVALID_ARGUMENT'],
    [['version', '--help', '--json'], 'INVALID_ARGUMENT'],
  ])('reports %j as a JSON error response', (args, code) => {
    const result = run(args);

    expect(result).toMatchObject({ exitCode: 2, stderr: '' });
    expect(JSON.parse(result.stdout)).toEqual({
      schemaVersion: SCHEMA_VERSION,
      ok: false,
      error: { code, message: expect.any(String) as string },
    });
  });

  it.each([[['\u001b[31mred']], [['\u001b[31mred', '--json']]])(
    'never writes raw escape characters echoed from arguments (%j)',
    (args) => {
      const { stdout, stderr } = run(args);

      expect(stdout + stderr).not.toContain('\u001b');
    },
  );
});
