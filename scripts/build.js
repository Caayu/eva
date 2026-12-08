/**
 * Removes `dist/` and compiles `src/` into it, so that output of deleted or renamed sources never
 * survives a build. The directory to remove is fixed relative to this file: it does not depend on the
 * working directory or on arguments. Links inside it, or `dist/` itself being one, are removed without
 * touching their targets.
 */
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import process from 'node:process';

const repository = join(import.meta.dirname, '..');
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');

rmSync(join(repository, 'dist'), { recursive: true, force: true, maxRetries: 3 });
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.build.json'], {
  cwd: repository,
  stdio: 'inherit',
  timeout: 120_000,
  killSignal: 'SIGKILL',
});
