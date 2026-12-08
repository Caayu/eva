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

## Getting started

Requirements: Node.js `^22.13.0`, `^24.0.0` or `>=26.0.0`, and npm. EVA has no runtime dependencies.
Build it from source:

```sh
npm ci
npm run build
node dist/cli/bin.js --help
```

To get an `eva` command on your `PATH`, run `npm link` in the repository (undo it with
`npm uninstall --global eva`).

| Command      | Result                                       |
| ------------ | -------------------------------------------- |
| `eva config` | Prints the resolved environment and settings |
| `eva doctor` | Reports which development tools are on PATH  |

Both accept `--json`. The [command-line reference](docs/CLI.md) covers every command and option, exit
codes, the JSON contract and known limitations.

## Principles

These principles guide the design of future work:

- **Agent-agnostic:** not tied to a specific AI agent or model.
- **Language-agnostic:** not tied to a specific programming language.
- **Evidence-first:** conclusions should be backed by verifiable evidence.
- **Local-first:** work should happen on the user's machine by default.
- **Token-efficient:** agents should receive only the context they need. This is a requirement for
  all future work; see [ADR 0001](docs/adr/0001-token-efficiency.md).
- **Security-conscious:** analyzed code and its contents are treated with care.

## Documentation

- [Command-line reference](docs/CLI.md)
- [Roadmap](docs/ROADMAP.md)
- [Packaging](docs/PACKAGING.md)
- [Contributing](CONTRIBUTING.md): development setup and project layout. AI agents must also follow
  [AGENTS.md](AGENTS.md).
- [Security policy](SECURITY.md)

## License

[MIT](LICENSE)
