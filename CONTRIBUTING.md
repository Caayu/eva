# Contributing to EVA

Thank you for your interest in EVA. The project is at an early stage, so please discuss significant
changes with the maintainers before implementing them.

## Setup

```sh
npm ci
npm run check
```

Use the Node.js versions listed in the [README](README.md#getting-started). `npm run check` must pass
before a change is submitted; run `npm run test:package` too when the build or the package changes.

| Command                | Description                                        |
| ---------------------- | -------------------------------------------------- |
| `npm run build`        | Remove `dist/` and compile `src/` into it          |
| `npm run typecheck`    | Type-check sources, tests and the test config      |
| `npm run lint`         | Run ESLint                                         |
| `npm run format`       | Format files with Prettier                         |
| `npm run format:check` | Check formatting without changing files            |
| `npm test`             | Build, then run the test suite once                |
| `npm run test:watch`   | Run tests in watch mode                            |
| `npm run check`        | Run formatting, lint, types, tests and a build     |
| `npm run test:package` | Check the tarball, then install it and run its CLI |
| `npm run baseline`     | Measure package size, JSON bytes and run time      |

CI runs `check` and `test:package` on Windows, Linux and macOS with Node.js 22.13.0, 24 and 26.

## Project layout

```text
src/      Environment, configuration and tool discovery, and the JSON contract
src/cli/  Command-line interface
tests/    Vitest unit and integration tests
scripts/  Build, package check and baseline measurement
docs/     Reference documentation and decision records
```

## Guidelines

- Keep changes focused and within the scope of the current [roadmap](docs/ROADMAP.md) version.
- Write code, comments, documentation and commit messages in English.
- Add or update tests for any change in behavior.
- Prefer simple code. Introduce abstractions only when there is a concrete need.
- Justify every new dependency.
- Document only what actually exists. Clearly label anything that is planned.

## Commits

- Write short, imperative commit subjects, such as `Add repository scanner`.
- Do not add `Co-authored-by` trailers for AI agents, models or assistants.
- Preserve legitimate human attribution.

The full rules for automated contributors are in [AGENTS.md](AGENTS.md).

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
