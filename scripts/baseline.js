/**
 * Prints the efficiency baseline described in docs/BASELINE.md: package size, size of the JSON
 * responses and wall-clock time of each command. Run it with `npm run baseline`, which needs a
 * build: `npm run build`.
 */
import { Buffer } from 'node:buffer';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import process from 'node:process';

const RUNS = 30;
const repository = join(import.meta.dirname, '..');
const cli = join(repository, 'dist', 'cli', 'bin.js');

/** Runs Node.js in the repository. Returns its output and how long the process took. */
function node(args, expectedStatus = 0) {
  const start = performance.now();
  const result = spawnSync(process.execPath, args, { cwd: repository, timeout: 60_000 });
  const milliseconds = performance.now() - start;
  if (result.status !== expectedStatus) {
    throw new Error(`node ${args.join(' ')} exited with ${result.status}`);
  }
  return { stdout: result.stdout, milliseconds };
}

/** Times repeated runs, after one that is discarded to warm file system caches. */
function measure(args, status) {
  node(args, status);
  const runs = Array.from({ length: RUNS }, () => node(args, status));
  const times = runs.map((run) => run.milliseconds).sort((a, b) => a - b);
  const median = (times[RUNS / 2 - 1] + times[RUNS / 2]) / 2;
  return {
    bytes: runs[0].stdout.length,
    medianMs: Math.round(median),
    minMs: Math.round(times[0]),
    maxMs: Math.round(times[RUNS - 1]),
  };
}

const npmCli = process.env['npm_execpath'];
if (!npmCli) {
  throw new Error('Run this script with `npm run baseline`');
}
const packed = JSON.parse(
  execFileSync(
    process.execPath,
    [npmCli, 'pack', '--dry-run', '--json', '--foreground-scripts=false'],
    {
      cwd: repository,
      encoding: 'utf8',
      timeout: 120_000,
    },
  ),
);
// An array or an object keyed by package name, depending on the version of npm.
const [{ size, unpackedSize, entryCount }] = Object.values(packed);

const report = {
  platform: `${process.platform} ${process.arch}`,
  nodeVersion: process.versions.node,
  runs: RUNS,
  workingDirectoryBytes: Buffer.byteLength(repository),
  package: { packedBytes: size, unpackedBytes: unpackedSize, files: entryCount },
  commands: {
    'node -e ""': measure(['-e', '']),
    'eva version --json': measure([cli, 'version', '--json']),
    'eva config --json': measure([cli, 'config', '--json']),
    'eva doctor --json': measure([cli, 'doctor', '--json']),
    'eva scan --json (error)': measure([cli, 'scan', '--json'], 2),
  },
};
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
