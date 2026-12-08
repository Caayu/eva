# Roadmap

This roadmap lists planned versions. Only the foundation has been implemented; everything after it is
**planned and not yet available**. Detailed scope is defined when work on a version starts, and the
plan may change.

## Requirements for every version

**Token efficiency** is a cross-cutting requirement, as decided in
[ADR 0001](adr/0001-token-efficiency.md): each version must keep what it returns to agents relevant
and bounded, without weakening evidence. It is not deferred to the evaluation version, which adds to,
and does not replace, measurement along the way.

## Versions

| Version | Theme                     | Status                  |
| ------- | ------------------------- | ----------------------- |
| v0.1.0  | Foundation                | Implemented, unreleased |
| v0.2.0  | Repository Discovery      | Planned                 |
| v0.3.0  | Code Intelligence         | Planned                 |
| v0.4.0  | Investigation Engine      | Planned                 |
| v0.5.0  | Validation Engine         | Planned                 |
| v0.6.0  | Agent Integration         | Planned                 |
| v0.7.0  | Open Source Contributions | Planned                 |
| v0.8.0  | Performance Intelligence  | Planned                 |
| v0.9.0  | Project Evolution         | Planned                 |
| v0.10.0 | Extensibility             | Planned                 |
| v0.11.0 | Evaluation and Hardening  | Planned                 |
| v1.0.0  | Public Release            | Planned                 |

## State of the foundation

As of 2026-12-08, v0.1.0 provides the `version`, `config` and `doctor` commands, JSON schema version 1,
no runtime dependencies, CI on nine environments, a [verified package](PACKAGING.md) named
`evolve-anything` and an [efficiency baseline](BASELINE.md).

It is not released: there is no tag, the package is `private` and it is not on npm. Before a first
publication:

- enable private vulnerability reporting, which is disabled; see [SECURITY.md](../SECURITY.md);
- confirm the package name is still available;
- decide the version and release process, then remove `private`.
