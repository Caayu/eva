# EVA (Evolve Anything)

> Understand any codebase. Find what matters. Make it better.

EVA is an open source project that aims to give AI agents the ability to investigate, validate and
improve software, regardless of the underlying model.

## Status

**Early foundation (v0.1.0, unreleased).** The repository contains the project setup and a minimal
command-line interface that prints its help and version, the environment and configuration it
resolves, and which development tools are on `PATH`. EVA does not yet analyze, index or modify any
code, and it is not published to any package registry.

See the [roadmap](docs/ROADMAP.md) for what is planned.

## Command-line interface

Build from source, then run the compiled entrypoint:

```sh
npm ci
npm run build
node dist/cli/bin.js --help
```

To get an `eva` command on your `PATH`, run `npm link` in the repository (undo it with
`npm uninstall --global eva`). The examples below assume you did.

CI runs the checks, then installs and runs the packaged CLI, on Windows, Linux and macOS with
Node.js 22.13.0, 24 and 26.

| Command              | Result                                       |
| -------------------- | -------------------------------------------- |
| `eva`                | Prints the help                              |
| `eva --help`         | Prints the help                              |
| `eva --version`      | Prints the version                           |
| `eva version`        | Prints the version                           |
| `eva version --json` | Prints the version as JSON                   |
| `eva config`         | Prints the resolved environment and settings |
| `eva config --json`  | Prints the same as JSON                      |
| `eva config --help`  | Prints the help of the `config` command      |
| `eva doctor`         | Reports which development tools are on PATH  |
| `eva doctor --json`  | Prints the same as JSON                      |
| `eva doctor --help`  | Prints the help of the `doctor` command      |

```console
$ eva version
0.1.0

$ eva version --json
{"schemaVersion":1,"ok":true,"data":{"name":"eva","version":"0.1.0"}}

$ eva scan
eva: Unknown command: "scan"
Run 'eva --help' for usage.

$ eva scan --json
{"schemaVersion":1,"ok":false,"error":{"code":"UNKNOWN_COMMAND","message":"Unknown command: \"scan\""}}
```

Arguments are checked from left to right and the first invalid one is reported. `--json` is accepted
only by the `version`, `config` and `doctor` commands. `--help` takes precedence over running a command.

### Environment and configuration

`eva config` shows the platform, architecture, Node.js version, working directory and workspace, and
where the workspace setting came from. It only reads: it creates nothing and runs nothing.

| Option            | Effect                          |
| ----------------- | ------------------------------- |
| `--cwd <path>`    | Selects the workspace directory |
| `--config <path>` | Loads a JSON configuration file |
| `--json`          | Prints a JSON response          |

`--cwd` selects the workspace; it does not change the working directory, so it does not affect how
`--config` is resolved. Both options take one value and may be given once. Write `--cwd=-name` for a
value that starts with a dash.

A configuration file is a UTF-8 JSON object, at most 64 KiB, with one optional field:

```json
{ "workspace": "../my project" }
```

Any other field, a wrong type or invalid JSON is an error. A file is loaded **only** when `--config`
names it; EVA never searches for one.

The workspace comes from the first of these that is set:

1. `--cwd`
2. `workspace` in the file given by `--config`
3. the working directory

Relative paths given on the command line are resolved against the working directory. Relative paths
in a configuration file are resolved against the directory containing that file. Use `/` in files
that must work on several platforms. A requested file is validated even when `--cwd` overrides it,
but an overridden workspace is not checked on disk.

The workspace must be an existing directory that can be listed.

Examples, run on Windows with the demo directory mapped to the drive `X:`:

```console
$ eva config
Platform:          win32
Architecture:      x64
Node.js:           24.12.0
Working directory: X:\
Workspace:         X:\
Workspace source:  default
Config file:       none

$ eva config --config settings/eva.json
Platform:          win32
Architecture:      x64
Node.js:           24.12.0
Working directory: X:\
Workspace:         X:\my project
Workspace source:  config
Config file:       X:\settings\eva.json

$ eva config --config settings/eva.json --cwd settings --json
{"schemaVersion":1,"ok":true,"data":{"environment":{"platform":"win32","arch":"x64","nodeVersion":"24.12.0","workingDirectory":"X:\\","workspace":"X:\\settings"},"configFile":"X:\\settings\\eva.json","sources":{"workspace":"cli"}}}

$ eva config --config settings/typo.json
eva: Configuration file "X:\settings\typo.json" has an unknown field: "workspce"

$ eva config --cwd missing --json
{"schemaVersion":1,"ok":false,"error":{"code":"WORKSPACE_NOT_FOUND","message":"Cannot find workspace \"X:\\missing\""}}
```

#### Limitations

- `workspace` is the only setting. There is no default configuration file, user-level configuration
  or environment variable override.
- Paths are normalized as text. Symbolic links are not resolved, and `~` and variables such as
  `$HOME` or `%USERPROFILE%` are not expanded by EVA.
- The configuration file is type-checked through the open handle and read with a hard 64 KiB limit.
  This does not isolate EVA from the file system: symbolic links are followed, another process may
  change the contents while they are read, and a stalled network or virtual file system can block.
  The workspace check likewise only reflects the moment it ran.
- The workspace is not inspected: EVA does not detect repositories or languages.
- JSON comments and trailing commas are not accepted. Errors about invalid JSON give no line number,
  so that file contents are never echoed.

### Tool discovery

`eva doctor` looks on `PATH` for these commands:

| Identifier | Command names, most preferred first                       |
| ---------- | --------------------------------------------------------- |
| `node`     | `node`                                                    |
| `npm`      | `npm`                                                     |
| `git`      | `git`                                                     |
| `ripgrep`  | `rg`                                                      |
| `python`   | `python3`, `python`; on Windows `python`, `py`, `python3` |
| `rust`     | `rustc`                                                   |
| `cargo`    | `cargo`                                                   |
| `cmake`    | `cmake`                                                   |
| `gcc`      | `gcc`                                                     |
| `clang`    | `clang`                                                   |
| `msvc`     | `cl`, on Windows only                                     |

Each command name is looked up in every directory, in `PATH` order, before the next name is tried.
Only `PATH` and `PATHEXT` are read from the environment.

- **Linux and macOS:** a match is a regular file with execute permission. Links are followed.
- **Windows:** names are completed with the extensions in `PATHEXT`, in order, or with `.com`,
  `.exe`, `.bat` and `.cmd` if it is unset. A link that cannot be followed is reported, labeled as a
  probable app execution alias, only when access to it is denied inside `Microsoft\WindowsApps`.
  Other such links are skipped, with a note.
- Empty and relative entries are never searched, so the current directory is only searched if
  `PATH` names it by an absolute path. On Windows, entries must start with a drive letter: UNC and
  device paths are ignored too. Every ignored entry is counted, including empty ones such as the one
  after a trailing separator.

A tool is `found`, `not_found` or `unsupported` (MSVC outside Windows). Missing tools are a normal
result: the exit code is `0`.

Example on Windows, with `PATH` limited to three installation directories and one relative entry,
`tools`:

```console
$ eva doctor
TOOL     STATUS       VERSION   PATH
node     found        24.12.0   C:\Program Files\nodejs\node.exe
npm      found        -         C:\Program Files\nodejs\npm.cmd
git      found        -         C:\Program Files\Git\cmd\git.exe
ripgrep  not found    -         -
python   not found    -         -
rust     not found    -         -
cargo    not found    -         -
cmake    found        -         C:\Program Files\CMake\bin\cmake.exe
gcc      not found    -         -
clang    not found    -         -
msvc     not found    -         -

Notes:
- npm: Batch script, which runs through cmd.exe.
- msvc: MSVC is usually on PATH only in a Visual Studio developer shell.
- Files are matched by name and never executed: a found tool may not work or be trustworthy.
- A version is null unless it is known without running the tool.
- Ignored PATH entries that are not local absolute paths: 1.
```

The JSON form is a single line; it is wrapped and shortened to two tools here:

```json
{
  "schemaVersion": 1,
  "ok": true,
  "data": {
    "tools": [
      {
        "id": "node",
        "status": "found",
        "path": "C:\\Program Files\\nodejs\\node.exe",
        "version": "24.12.0",
        "limitations": []
      },
      { "id": "ripgrep", "status": "not_found", "path": null, "version": null, "limitations": [] }
    ],
    "limitations": [
      "Files are matched by name and never executed: a found tool may not work or be trustworthy.",
      "A version is null unless it is known without running the tool.",
      "Ignored PATH entries that are not local absolute paths: 1."
    ]
  }
}
```

#### Limitations

- **Presence is not proof.** Files are matched by name only and are never executed, opened or
  verified. A found file may be broken, be a different program or be malicious.
- **Versions:** only that of the Node.js running EVA is reported, when it is the one found. All
  others are `null`.
- Only `PATH` is searched. Installations elsewhere are reported as `not_found`; in particular MSVC
  outside a developer shell. Shell aliases and functions are not seen.
- A shell may resolve a command differently, for example by searching the current directory first on
  Windows.
- EVA makes no network requests, but a mapped drive, network mount or link on `PATH` is read like
  any directory, which may reach the network or be slow.
- Tests use stand-in files in temporary directories, not real installations of these tools.

### Output streams

- Without `--json`, results go to stdout and errors go to stderr.
- With `--json`, stdout contains exactly one line holding one JSON response, for both success and
  errors. Check the exit code or the `ok` field to tell them apart.
- The CLI never prints ANSI colors. Control characters coming from arguments, paths or files are
  written as `\uXXXX`, which leaves JSON values unchanged once parsed.

### Exit codes

| Code | Meaning                                                        |
| ---- | -------------------------------------------------------------- |
| `0`  | Success                                                        |
| `1`  | Unexpected internal failure; no JSON response is guaranteed    |
| `2`  | Invalid usage: unknown command, unknown option or bad argument |
| `3`  | Invalid or inaccessible configuration file or workspace        |

### JSON contract (schema version 1)

```ts
type CliResponse<Data> =
  | { schemaVersion: 1; ok: true; data: Data }
  | { schemaVersion: 1; ok: false; error: { code: ErrorCode; message: string } };

type ErrorCode =
  // exit code 2
  | 'UNKNOWN_COMMAND'
  | 'UNKNOWN_OPTION'
  | 'INVALID_ARGUMENT'
  // exit code 3
  | 'CONFIG_NOT_FOUND'
  | 'CONFIG_UNREADABLE'
  | 'CONFIG_INVALID'
  | 'WORKSPACE_NOT_FOUND'
  | 'WORKSPACE_NOT_DIRECTORY'
  | 'WORKSPACE_UNREADABLE';

// `data` of `eva version --json`
interface VersionData {
  name: 'eva';
  version: string;
}

// `data` of `eva doctor --json`
interface DoctorData {
  tools: {
    id: ToolId;
    status: 'found' | 'not_found' | 'unsupported';
    path: string | null; // absolute
    version: string | null;
    limitations: string[]; // human-readable
  }[];
  limitations: string[]; // human-readable
}

type ToolId =
  | 'node'
  | 'npm'
  | 'git'
  | 'ripgrep'
  | 'python'
  | 'rust'
  | 'cargo'
  | 'cmake'
  | 'gcc'
  | 'clang'
  | 'msvc';

// `data` of `eva config --json`
interface ConfigData {
  environment: {
    platform: string; // process.platform
    arch: string; // process.arch
    nodeVersion: string; // without the leading "v"
    workingDirectory: string; // absolute
    workspace: string; // absolute
  };
  configFile: string | null; // absolute; null without --config
  sources: { workspace: 'cli' | 'config' | 'default' };
}
```

`schemaVersion` changes only when a field is removed or renamed, or its type or meaning changes. New
fields, error codes and tool identifiers may appear without a new version, so ignore unknown fields
and tools and treat unknown codes as a generic failure. `message` and `limitations` are meant for
humans and their wording may change.

These types and the `SCHEMA_VERSION` constant are exported by the library entrypoint. Importing it
does not run the CLI.

## Principles

These principles guide the design of future work:

- **Agent-agnostic:** not tied to a specific AI agent or model.
- **Language-agnostic:** not tied to a specific programming language.
- **Evidence-first:** conclusions should be backed by verifiable evidence.
- **Local-first:** work should happen on the user's machine by default.
- **Token-efficient:** agents should receive only the context they need. This is a requirement for
  all future work; see [ADR 0001](docs/adr/0001-token-efficiency.md).
- **Security-conscious:** analyzed code and its contents are treated with care.

## Development

Requirements: Node.js `^22.13.0`, `^24.0.0` or `>=26.0.0`, and npm.

```sh
npm ci
npm run check
```

| Command                | Description                                    |
| ---------------------- | ---------------------------------------------- |
| `npm run build`        | Compile `src/` into `dist/`                    |
| `npm run typecheck`    | Type-check sources, tests and the test config  |
| `npm run lint`         | Run ESLint                                     |
| `npm run format`       | Format files with Prettier                     |
| `npm run format:check` | Check formatting without changing files        |
| `npm test`             | Build, then run the test suite once            |
| `npm run test:watch`   | Run tests in watch mode                        |
| `npm run check`        | Run formatting, lint, types, tests and a build |
| `npm run test:package` | Install the built tarball and run its CLI      |

## Project layout

```text
src/      Environment, configuration and tool discovery, and the JSON contract
src/cli/  Command-line interface
tests/    Vitest unit and integration tests
scripts/  Check of the packaged CLI
docs/     Project documentation and decision records
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). AI agents working on this repository must also follow
[AGENTS.md](AGENTS.md). To report a vulnerability, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
