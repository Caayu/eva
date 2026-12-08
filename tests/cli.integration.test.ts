import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as {
  version: string;
  bin: { eva: string };
};
/** The compiled file registered as the `eva` executable. */
const bin = fileURLToPath(new URL(manifest.bin.eva, root));

function node(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const { status, stdout, stderr } = spawnSync(process.execPath, args, {
    cwd: fileURLToPath(root),
    encoding: 'utf8',
    // Ask for colors to prove that the output does not depend on it.
    env: { ...process.env, FORCE_COLOR: '1' },
  });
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

describe('library entrypoint', () => {
  it('produces no output and no exit code when imported', () => {
    const script = "await import('eva'); console.log(process.exitCode ?? 'unset');";

    expect(node(['--input-type=module', '--eval', script, '--', 'scan'])).toEqual({
      status: 0,
      stdout: 'unset\n',
      stderr: '',
    });
  });
});
