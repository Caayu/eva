import { parseArgs } from 'node:util';
import { SCHEMA_VERSION } from '../contract.js';
import type { CliResponse, ErrorCode, ErrorDetail, VersionData } from '../contract.js';
import { safeStringify } from '../escape.js';
import { VERSION } from '../index.js';

/** Exit code 1 is left to Node.js, which uses it for uncaught exceptions. */
export const EXIT_CODE = { success: 0, usageError: 2 } as const;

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

Commands:
  version    Print the EVA version

Options:
  --help     Show this help
  --version  Print the EVA version
  --json     Print a JSON response (version command only)

Exit codes:
  0  Success
  1  Unexpected internal failure
  2  Invalid usage
`;

const OPTIONS = {
  help: { type: 'boolean' },
  version: { type: 'boolean' },
  json: { type: 'boolean' },
} as const;

type Invocation =
  | { readonly action: 'help' | 'version'; readonly json: boolean }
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
  const json = tokens.some(
    (token) => token.kind === 'option' && token.rawName === '--json' && token.value === undefined,
  );
  const fail = (code: ErrorCode, message: string): Invocation => ({
    action: 'fail',
    json,
    error: { code, message },
  });
  // Quoting escapes control characters, so arguments cannot inject terminal sequences.
  const quote = (value: string): string => safeStringify(value);

  const flags = new Set<string>();
  let command: 'version' | undefined;

  for (const token of tokens) {
    if (token.kind === 'positional') {
      if (command !== undefined) {
        return fail('INVALID_ARGUMENT', `Unexpected argument: ${quote(token.value)}`);
      }
      if (token.value !== 'version') {
        return fail('UNKNOWN_COMMAND', `Unknown command: ${quote(token.value)}`);
      }
      command = token.value;
    } else if (token.kind === 'option') {
      if (!Object.hasOwn(OPTIONS, token.name)) {
        // Show short option groups such as `-abc` as typed.
        const typed = token.rawName.startsWith('--') ? token.rawName : args[token.index];
        return fail('UNKNOWN_OPTION', `Unknown option: ${quote(typed ?? token.rawName)}`);
      }
      if (token.value !== undefined) {
        return fail('INVALID_ARGUMENT', `Option ${token.rawName} does not take a value`);
      }
      flags.add(token.name);
    }
  }

  if (json && command !== 'version') {
    return fail('INVALID_ARGUMENT', 'Option --json is only supported by the version command');
  }
  if (json && flags.has('help')) {
    return fail('INVALID_ARGUMENT', 'Option --json cannot be combined with --help');
  }
  if (flags.has('version') && command !== undefined) {
    return fail('INVALID_ARGUMENT', 'Option --version cannot be combined with a command');
  }

  const wantsVersion = command === 'version' || flags.has('version');
  return { action: !flags.has('help') && wantsVersion ? 'version' : 'help', json };
}

/** Serializes a response as a single line. In JSON mode it is the only thing written to stdout. */
function toJson(response: CliResponse<VersionData>): string {
  return `${safeStringify(response)}\n`;
}

/** Runs the CLI for the given arguments (without the Node.js and script paths). */
export function run(args: readonly string[]): CliResult {
  const invocation = parse(args);

  if (invocation.action === 'fail') {
    const { error, json } = invocation;
    return {
      exitCode: EXIT_CODE.usageError,
      stdout: json ? toJson({ schemaVersion: SCHEMA_VERSION, ok: false, error }) : '',
      stderr: json ? '' : `eva: ${error.message}\nRun 'eva --help' for usage.\n`,
    };
  }

  let stdout = HELP;
  if (invocation.action === 'version') {
    stdout = invocation.json
      ? toJson({
          schemaVersion: SCHEMA_VERSION,
          ok: true,
          data: { name: 'eva', version: VERSION },
        })
      : `${VERSION}\n`;
  }

  return { exitCode: EXIT_CODE.success, stdout, stderr: '' };
}
