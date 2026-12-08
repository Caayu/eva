import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { TestProject } from 'vitest/node';

/** Builds `dist/` so that integration tests never run against missing or outdated output. */
export default function setup(project: TestProject): void {
  const build = (): void => {
    execFileSync(process.execPath, ['scripts/build.js'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      stdio: 'inherit',
      timeout: 120_000,
      killSignal: 'SIGKILL',
    });
  };

  build();
  project.onTestsRerun(build);
}
