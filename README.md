# EVA (Evolve Anything)

> Understand any codebase. Find what matters. Make it better.

EVA is an open source project that aims to give AI agents the ability to investigate, validate and
improve software, regardless of the underlying model.

## Status

**Early foundation (v0.1.0, unreleased).** The repository contains the project setup and a minimal
command-line interface that only prints its help and version. EVA does not yet analyze, index or
modify any code, and it is not published to any package registry.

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

So far the CLI has been tested only on Windows.

| Command              | Result                     |
| -------------------- | -------------------------- |
| `eva`                | Prints the help            |
| `eva --help`         | Prints the help            |
| `eva --version`      | Prints the version         |
| `eva version`        | Prints the version         |
| `eva version --json` | Prints the version as JSON |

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
only by the `version` command. `--help` takes precedence over printing the version.

### Output streams

- Without `--json`, results go to stdout and errors go to stderr.
- With `--json`, stdout contains exactly one line holding one JSON response, for both success and
  usage errors. Check the exit code or the `ok` field to tell them apart.
- The CLI never prints ANSI colors.

### Exit codes

| Code | Meaning                                                        |
| ---- | -------------------------------------------------------------- |
| `0`  | Success                                                        |
| `1`  | Unexpected internal failure; no JSON response is guaranteed    |
| `2`  | Invalid usage: unknown command, unknown option or bad argument |

### JSON contract (schema version 1)

```ts
type CliResponse<Data> =
  | { schemaVersion: 1; ok: true; data: Data }
  | { schemaVersion: 1; ok: false; error: { code: ErrorCode; message: string } };

type ErrorCode = 'UNKNOWN_COMMAND' | 'UNKNOWN_OPTION' | 'INVALID_ARGUMENT';

// `data` of `eva version --json`
interface VersionData {
  name: 'eva';
  version: string;
}
```

`schemaVersion` changes only when a field is removed or renamed, or its type or meaning changes. New
fields and error codes may appear without a new version, so ignore unknown fields and treat unknown
codes as a generic failure. `message` is meant for humans and its wording may change.

These types and the `SCHEMA_VERSION` constant are exported by the library entrypoint. Importing it
does not run the CLI.

## Principles

These principles guide the design of future work:

- **Agent-agnostic:** not tied to a specific AI agent or model.
- **Language-agnostic:** not tied to a specific programming language.
- **Evidence-first:** conclusions should be backed by verifiable evidence.
- **Local-first:** work should happen on the user's machine by default.
- **Token-efficient:** agents should receive only the context they need.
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

## Project layout

```text
src/      Library source code and JSON contract
src/cli/  Command-line interface
tests/    Vitest unit and integration tests
docs/     Project documentation
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). AI agents working on this repository must also follow
[AGENTS.md](AGENTS.md). To report a vulnerability, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
