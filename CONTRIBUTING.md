# Contributing to EVA

Thank you for your interest in EVA. The project is at an early stage, so please discuss significant
changes with the maintainers before implementing them.

## Setup

```sh
npm ci
npm run check
```

`npm run check` must pass before a change is submitted. The individual commands are listed in the
[README](README.md#development).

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
