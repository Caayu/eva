/**
 * Packs the package as npm would publish it and checks the tarball: exact contents, no leftovers of
 * earlier builds, no links to files that are not packed, reproducibility and size. Then installs it into an empty temporary project, runs the
 * installed `eva` command and checks its source maps. Run it with `npm run test:package`.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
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
  // Leftovers of an earlier build, and a link whose target the cleanup must not follow.
  const dist = join(repository, 'dist');
  const outside = join(root, 'outside');
  mkdirSync(outside);
  writeFileSync(join(outside, 'keep'), '');
  mkdirSync(join(dist, 'removed'), { recursive: true });
  const stale = [join(dist, 'stale.js'), join(dist, 'removed', 'stale.d.ts')];
  for (const path of stale) writeFileSync(path, '');
  // A junction on Windows, which needs no privileges; a symbolic link elsewhere.
  rmSync(join(dist, 'link'), { recursive: true, force: true });
  symlinkSync(outside, join(dist, 'link'), 'junction');

  /** Packs into a new directory. Packing runs the `prepack` script, which rebuilds `dist/`. */
  const pack = (name) => {
    const destination = join(root, name);
    mkdirSync(destination);
    // The flag keeps the output of lifecycle scripts out of the JSON.
    const output = npm(
      ['pack', '--json', '--foreground-scripts=false', '--pack-destination', destination],
      repository,
    );
    // An array or an object keyed by package name, depending on the version of npm.
    const [result] = Object.values(JSON.parse(output));
    return { ...result, tarball: join(destination, result.filename) };
  };
  const packed = pack('first');

  assert.deepEqual(stale.filter(existsSync), [], 'The build kept stale files');
  assert.ok(existsSync(join(outside, 'keep')), 'The cleanup followed a link out of dist/');

  const sources = readdirSync(join(repository, 'src'), { recursive: true })
    .map((path) => path.replaceAll('\\', '/'))
    .filter((path) => path.endsWith('.ts'))
    .map((path) => path.slice(0, -'.ts'.length));
  const expected = [
    'LICENSE',
    'README.md',
    'package.json',
    ...sources.flatMap((name) => ['.d.ts', '.js', '.js.map'].map((end) => `dist/${name}${end}`)),
  ];
  assert.deepEqual(
    packed.files.map((file) => file.path).sort(),
    expected.sort(),
    'Unexpected or missing files in the tarball',
  );

  // Relative links in packed documents must lead to packed files.
  for (const document of expected.filter((path) => path.endsWith('.md'))) {
    const text = readFileSync(join(repository, document), 'utf8');
    const broken = [...text.matchAll(/\]\(([^)#\s]+)/g)]
      .map(([, target]) => target)
      .filter((target) => !/^[a-z]+:/i.test(target) && !expected.includes(target));
    assert.deepEqual(broken, [], `${document} links to files that are not packed`);
  }

  assert.equal(pack('second').shasum, packed.shasum, 'Two packs of the same sources differ');

  const project = join(root, 'project');
  mkdirSync(project);
  writeFileSync(join(project, 'package.json'), '{"private":true}');
  // The package has no runtime dependencies, so installing it needs no network.
  npm(['install', '--offline', '--no-audit', '--no-fund', packed.tarball], project);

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

  const script = "const eva = await import('evolve-anything'); console.log(eva.SCHEMA_VERSION);";
  assert.equal(
    run(process.execPath, ['--input-type=module', '--eval', script], { cwd: project }),
    '1\n',
  );

  // Each installed source map must carry the current source, and Node.js must be able to load it.
  const installed = join(project, 'node_modules', manifest.name, 'dist');
  for (const name of sources) {
    const code = readFileSync(join(installed, `${name}.js`), 'utf8');
    const mapName = `${name.split('/').at(-1)}.js.map`;
    assert.ok(code.includes(`//# sourceMappingURL=${mapName}`), `${name}.js has no source map`);
    const map = JSON.parse(readFileSync(join(installed, `${name}.js.map`), 'utf8'));
    const source = readFileSync(join(repository, 'src', `${name}.ts`), 'utf8');
    assert.deepEqual(map.sourcesContent, [source], `${name}.js.map lacks its source`);
  }
  // A real stack trace: `run()` given a non-array throws inside the installed CLI.
  const crash = `const { run } = await import('./node_modules/${manifest.name}/dist/cli/run.js'); run(null);`;
  const crashed = spawnSync(
    process.execPath,
    ['--enable-source-maps', '--input-type=module', '--eval', crash],
    { cwd: project, encoding: 'utf8', timeout: 120_000, killSignal: 'SIGKILL' },
  );
  assert.match(
    crashed.stderr,
    /src[\\/]cli[\\/]run\.ts:\d+:\d+/,
    'Stack trace not mapped to source',
  );

  process.stdout.write(
    [
      `Installed and ran ${packed.filename} on Node.js ${process.version}.`,
      `Packed: ${packed.size} bytes. Unpacked: ${packed.unpackedSize} bytes. Files: ${packed.entryCount}.`,
      `SHA-1: ${packed.shasum}`,
      '',
    ].join('\n'),
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
