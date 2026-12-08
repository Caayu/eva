# EVA (Evolve Anything)

> Understand any codebase. Find what matters. Make it better.

EVA is an open source project that aims to give AI agents the ability to investigate, validate and
improve software, regardless of the underlying model.

## Status

**Early foundation (v0.1.0, unreleased).** The repository currently contains only the project setup:
tooling, documentation and a minimal source module. EVA does not yet analyze, index or modify any
code, and it is not published to any package registry.

See the [roadmap](docs/ROADMAP.md) for what is planned.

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
| `npm test`             | Run the test suite once                        |
| `npm run test:watch`   | Run tests in watch mode                        |
| `npm run check`        | Run formatting, lint, types, tests and a build |

## Project layout

```text
src/     Library source code
tests/   Vitest tests
docs/    Project documentation
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). AI agents working on this repository must also follow
[AGENTS.md](AGENTS.md). To report a vulnerability, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
