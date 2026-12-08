# Packaging

EVA is **not published**: `package.json` is marked `private`, and there are no releases.

The package is named `evolve-anything`, because `eva` belongs to another package on npm. The command
it installs is `eva`, which is also the `name` reported by `eva version --json`. On 2026-12-08 the
registry had no package named `evolve-anything`. This does not reserve the name, and npm can still
reject it at publication, for example as too similar to an existing one.

## What the package contains

`package.json`, `README.md`, `LICENSE` and, in `dist/`, one `.js`, `.js.map` and `.d.ts` file per
source file. The source maps embed the TypeScript sources, so run Node.js with `--enable-source-maps`
to get stack traces that point to them. The sources are not shipped as separate files.

Other documentation is not packed either, so the README links to it on GitHub, on the `main` branch:
those links describe the latest sources, not necessarily the installed version.

`npm pack` rebuilds `dist/` from scratch first, so leftovers of earlier builds are never packed.

## Checking it

`npm run test:package` verifies the exact list of files, that stale output is removed, that two packs
of the same sources are identical, that relative links in the packed documents lead to packed files,
the installed command and the source maps. It prints the packed and unpacked sizes. Reproducibility is
only checked between two packs on the same machine and toolchain.

## Before a first publication

- **Confirm the package name** is still available.
- **Set up private vulnerability reporting**; see [SECURITY.md](../SECURITY.md).
- Decide the version, remove `private` and define the release process.
