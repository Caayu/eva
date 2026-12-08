import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';

const created: string[] = [];

/** Time limit of the subprocesses of tests, so that a hung one fails instead of stalling the run. */
export const SUBPROCESS_LIMIT = { timeout: 30_000, killSignal: 'SIGKILL' } as const;

/** Creates an empty directory whose name contains spaces and non-ASCII characters. */
export function makeTempDir(): string {
  // The real path is what a child process started there reports.
  const directory = realpathSync.native(mkdtempSync(join(tmpdir(), 'eva test ção 日本 ')));
  created.push(directory);
  return directory;
}

export function removeTempDirs(): void {
  for (const directory of created.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** Every path below `directory`, to prove that nothing was created or removed. */
export function listTree(directory: string): string[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' }).sort();
}

/** The superuser ignores permissions, so denial cannot be tested as root. */
export const canDenyRead = process.getuid?.() !== 0;

/** Denies reading a file or listing a directory. Returns a function that restores access. */
export function denyRead(path: string): () => void {
  if (process.platform === 'win32') {
    const { username } = userInfo();
    const icacls = (...args: string[]): void => {
      execFileSync('icacls', [path, ...args], { ...SUBPROCESS_LIMIT, stdio: 'ignore' });
    };
    icacls('/deny', `${username}:(RD)`);
    return () => {
      icacls('/remove:d', username);
    };
  }

  const { mode } = statSync(path);
  chmodSync(path, 0o000);
  return () => {
    chmodSync(path, mode);
  };
}
