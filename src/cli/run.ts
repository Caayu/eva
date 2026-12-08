import { parseArgs } from 'node:util';
import { resolveConfiguration } from '../config.js';
import type { ConfigOptions } from '../config.js';
import { SCHEMA_VERSION } from '../contract.js';
import type { CliResponse, ConfigData, ErrorCode, ErrorDetail, VersionData } from '../contract.js';
import { EvaError } from '../errors.js';
import { escapeControls, safeStringify } from '../escape.js';
import { VERSION } from '../index.js';

/** Exit code 1 is left to Node.js, which uses it for uncaught exceptions. */
export const EXIT_CODE = { success: 0, usageError: 2, configurationError: 3 } as const;

/** Everything an invocation produces. The caller is responsible for the actual I/O. */
export interface CliResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

const HELP = `EVA (Evolve Anything)

Usage:
  eva [options]
  eva version [--json]
  eva config [--cwd <path>] [--config <path>] [--json]

Commands:
  version    Print the EVA version
  config     Print the resolved environment and configuration

Options:
  --help     Show this help
  --version  Print the EVA version
  --json     Print a JSON response (version and config commands)

Exit codes:
  0  Success
  1  Unexpected internal failure
  2  Invalid usage
  3  Invalid configuration or workspace
`;

const CONFIG_HELP = `Print the resolved environment and configuration

Usage:
  eva config [--cwd <path>] [--config <path>] [--json]

Options:
  --cwd <path>     Select the workspace directory
  --config <path>  Load a JSON configuration file
  --json           Print a JSON response
  --help           Show this help

Relative paths in options are resolved against the current directory.
Relative paths in a configuration file are resolved against its directory.

Precedence: command-line options, then the configuration file, then defaults.
No configuration file is loaded unless --config is given.
`;

const OPTIONS = {
  help: { type: 'boolean' },
  version: { type: 'boolean' },
  json: { type: 'boolean' },
  cwd: { type: 'string' },
  config: { type: 'string' },
} as const;

type Invocation =
  | { readonly action: 'help'; readonly json: boolean; readonly text: string }
  | { readonly action: 'version'; readonly json: boolean }
  | { readonly action: 'config'; readonly json: boolean; readonly options: ConfigOptions }
  | { readonly action: 'fail'; readonly json: boolean; readonly error: ErrorDetail };

/** Validates arguments from left to right and reports the first invalid one. */
function parse(args: readonly string[]): Invocation {
  // Non-strict parsing keeps error messages under our control instead of varying with Node.js.
  const { tokens } = parseArgs({
    args: [...args],
    options: OPTIONS,
    strict: false,
    allowPositionals: true,
    tokens: true,
  });

  // Determined up front so that errors found before `--json` are also reported as JSON.
  // A `--json` taken as the value of `--cwd` or `--config` also counts: that value was forgotten.
  const json = tokens.some(
    (token) =>
      token.kind === 'option' &&
      ((token.rawName === '--json' && token.value === undefined) ||
        (token.value === '--json' && !token.inlineValue)),
  );
  const fail = (code: ErrorCode, message: string): Invocation => ({
    action: 'fail',
    json,
    error: { code, message },
  });
  // Quoting escapes control characters, so arguments cannot inject terminal sequences.
  const quote = (value: string): string => safeStringify(value);

  const flags = new Set<string>();
  const paths: { cwd?: string; config?: string } = {};
  let command: 'version' | 'config' | undefined;

  for (const token of tokens) {
    if (token.kind === 'positional') {
      if (command !== undefined) {
        return fail('INVALID_ARGUMENT', `Unexpected argument: ${quote(token.value)}`);
      }
      if (token.value !== 'version' && token.value !== 'config') {
        return fail('UNKNOWN_COMMAND', `Unknown command: ${quote(token.value)}`);
      }
      command = token.value;
    } else if (token.kind === 'option') {
      if (!Object.hasOwn(OPTIONS, token.name)) {
        // Show short option groups such as `-abc` as typed.
        const typed = token.rawName.startsWith('--') ? token.rawName : args[token.index];
        return fail('UNKNOWN_OPTION', `Unknown option: ${quote(typed ?? token.rawName)}`);
      }
      if (token.name === 'cwd' || token.name === 'config') {
        // A separate value starting with `-` is most likely the next option.
        if (!token.value || (!token.inlineValue && token.value.startsWith('-'))) {
          return fail('INVALID_ARGUMENT', `Option ${token.rawName} requires a value`);
        }
        if (paths[token.name] !== undefined) {
          return fail('INVALID_ARGUMENT', `Option ${token.rawName} was given more than once`);
        }
        paths[token.name] = token.value;
      } else if (token.value !== undefined) {
        return fail('INVALID_ARGUMENT', `Option ${token.rawName} does not take a value`);
      } else {
        flags.add(token.name);
      }
    }
  }

  if (json && command === undefined) {
    return fail('INVALID_ARGUMENT', 'Option --json requires the version or config command');
  }
  const [pathOption] = Object.keys(paths);
  if (command !== 'config' && pathOption !== undefined) {
    return fail(
      'INVALID_ARGUMENT',
      `Option --${pathOption} is only supported by the config command`,
    );
  }
  if (json && flags.has('help')) {
    return fail('INVALID_ARGUMENT', 'Option --json cannot be combined with --help');
  }
  if (flags.has('version') && command !== undefined) {
    return fail('INVALID_ARGUMENT', 'Option --version cannot be combined with a command');
  }

  if (!flags.has('help')) {
    if (command === 'config') {
      return { action: 'config', json, options: paths };
    }
    if (command === 'version' || flags.has('version')) {
      return { action: 'version', json };
    }
  }
  return { action: 'help', json, text: command === 'config' ? CONFIG_HELP : HELP };
}

/** Serializes a response as a single line. In JSON mode it is the only thing written to stdout. */
function toJson(response: CliResponse<VersionData | ConfigData>): string {
  return `${safeStringify(response)}\n`;
}

function succeed(stdout: string): CliResult {
  return { exitCode: EXIT_CODE.success, stdout, stderr: '' };
}

function reject(json: boolean, exitCode: number, error: ErrorDetail, hint = ''): CliResult {
  return {
    exitCode,
    stdout: json ? toJson({ schemaVersion: SCHEMA_VERSION, ok: false, error }) : '',
    stderr: json ? '' : `eva: ${error.message}\n${hint}`,
  };
}

function formatConfig({ environment, configFile, sources }: ConfigData): string {
  const rows: [label: string, value: string][] = [
    ['Platform', environment.platform],
    ['Architecture', environment.arch],
    ['Node.js', environment.nodeVersion],
    ['Working directory', environment.workingDirectory],
    ['Workspace', environment.workspace],
    ['Workspace source', sources.workspace],
    ['Config file', configFile ?? 'none'],
  ];
  return rows
    .map(([label, value]) => `${`${label}:`.padEnd(19)}${escapeControls(value)}\n`)
    .join('');
}

/**
 * Runs the CLI for the given arguments (without the Node.js and script paths).
 *
 * @param workingDirectory Absolute directory that relative paths refer to. Defaults to that of the
 *   process.
 */
export function run(args: readonly string[], workingDirectory?: string): CliResult {
  const invocation = parse(args);
  const { json } = invocation;

  switch (invocation.action) {
    case 'fail':
      return reject(json, EXIT_CODE.usageError, invocation.error, "Run 'eva --help' for usage.\n");
    case 'help':
      return succeed(invocation.text);
    case 'version':
      return succeed(
        json
          ? toJson({
              schemaVersion: SCHEMA_VERSION,
              ok: true,
              data: { name: 'eva', version: VERSION },
            })
          : `${VERSION}\n`,
      );
    case 'config':
      try {
        const data = resolveConfiguration(invocation.options, workingDirectory ?? process.cwd());
        return succeed(
          json ? toJson({ schemaVersion: SCHEMA_VERSION, ok: true, data }) : formatConfig(data),
        );
      } catch (error) {
        if (!(error instanceof EvaError)) {
          throw error;
        }
        const { code, message } = error;
        return reject(json, EXIT_CODE.configurationError, { code, message });
      }
  }
}
