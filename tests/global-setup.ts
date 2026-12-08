import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { TestProject } from 'vitest/node';

/** Builds `dist/` so that integration tests never run against missing or outdated output. */
export default function setup(project: TestProject): void {
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  const build = (): void => {
    execFileSync(process.execPath, [tsc, '-p', 'tsconfig.build.json'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      stdio: 'inherit',
      timeout: 120_000,
      killSignal: 'SIGKILL',
    });
  };

  build();
  project.onTestsRerun(build);
}
