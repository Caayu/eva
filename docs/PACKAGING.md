# Packaging

EVA is **not published**: `package.json` is marked `private`, and there are no releases.

## What the package contains

`package.json`, `README.md`, `LICENSE` and, in `dist/`, one `.js`, `.js.map` and `.d.ts` file per
source file. The source maps embed the TypeScript sources, so run Node.js with `--enable-source-maps`
to get stack traces that point to them. The sources are not shipped as separate files.

`npm pack` rebuilds `dist/` from scratch first, so leftovers of earlier builds are never packed.

## Checking it

`npm run test:package` verifies the exact list of files, that stale output is removed, that two packs
of the same sources are identical, the installed command and the source maps. It prints the packed and
unpacked sizes. Reproducibility is only checked between two packs on the same machine and toolchain.

## Before a first publication

- **Choose the package name.** `eva` belongs to another package on npm. On 2026-12-08 the registry had
  no package named `evolve-anything`, which is the suggested name. This does not reserve it, and npm
  can still reject a new name, for example as too similar to an existing one. Renaming also changes
  the import specifier and the instructions that mention `eva` as a package; the command can remain
  `eva`.
- **Set up private vulnerability reporting**; see [SECURITY.md](../SECURITY.md).
- Decide the version, remove `private` and define the release process.
