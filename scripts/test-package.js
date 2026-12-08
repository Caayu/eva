/**
 * Packs the package as npm would publish it, installs the tarball into an empty temporary project and
 * runs the installed `eva` command. Needs a built `dist/`; run it with `npm run test:package`.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

const repository = join(import.meta.dirname, '..');
const manifest = JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8'));
const npmCli = process.env['npm_execpath'];
assert.ok(npmCli, 'Run this script with `npm run test:package`');

/** Runs a command with a time limit and checks its exit code. Returns what it printed. */
function run(command, args, { cwd, shell = false, status = 0 }) {
  const result = spawnSync(command, args, {
    cwd,
    shell,
    encoding: 'utf8',
    timeout: 120_000,
    killSignal: 'SIGKILL',
  });
  if (result.error) {
    throw result.error;
  }
  assert.equal(
    result.status,
    status,
    `${command} ${args.join(' ')}\n${result.stdout}${result.stderr}`,
  );
  return result.stdout;
}

const npm = (args, cwd) => run(process.execPath, [npmCli, ...args], { cwd });

// Spaces and non-ASCII characters, as in many user directories.
const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'eva package ção ')));
try {
  const output = npm(['pack', '--json', '--pack-destination', root], repository);
  // An array or an object keyed by package name, depending on the version of npm.
  const [packed] = Object.values(JSON.parse(output));
  const unexpected = packed.files
    .map((file) => file.path)
    .filter((path) => !/^(dist\/|(package\.json|README\.md|LICENSE)$)/.test(path));
  assert.deepEqual(unexpected, [], 'Unexpected files in the tarball');

  const project = join(root, 'project');
  mkdirSync(project);
  writeFileSync(join(project, 'package.json'), '{"private":true}');
  // The package has no runtime dependencies, so installing it needs no network.
  npm(['install', '--offline', '--no-audit', '--no-fund', join(root, packed.filename)], project);

  /** Runs the command that npm installed, through its shim. The arguments are fixed literals. */
  const eva = (args, status = 0) =>
    process.platform === 'win32'
      ? run(`node_modules\\.bin\\eva.cmd ${args.join(' ')}`, [], {
          cwd: project,
          shell: true,
          status,
        })
      : run(join(project, 'node_modules', '.bin', 'eva'), args, { cwd: project, status });

  assert.equal(eva(['--version']), `${manifest.version}\n`);
  assert.match(eva(['--help']), /Usage:/);
  assert.deepEqual(JSON.parse(eva(['version', '--json'])), {
    schemaVersion: 1,
    ok: true,
    data: { name: 'eva', version: manifest.version },
  });

  const { environment } = JSON.parse(eva(['config', '--json'])).data;
  assert.equal(environment.workspace, project);
  assert.equal(environment.nodeVersion, process.versions.node);

  const { tools } = JSON.parse(eva(['doctor', '--json'])).data;
  assert.equal(tools.find((tool) => tool.id === 'node').status, 'found');

  assert.equal(JSON.parse(eva(['scan', '--json'], 2)).error.code, 'UNKNOWN_COMMAND');

  const script = "const eva = await import('eva'); console.log(eva.SCHEMA_VERSION);";
  assert.equal(
    run(process.execPath, ['--input-type=module', '--eval', script], { cwd: project }),
    '1\n',
  );

  process.stdout.write(`Installed and ran ${packed.filename} on Node.js ${process.version}.\n`);
} finally {
  rmSync(root, { recursive: true, force: true });
}
