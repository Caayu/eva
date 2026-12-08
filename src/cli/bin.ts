#!/usr/bin/env node
import { run } from './run.js';

const { stdout, stderr, exitCode } = run(process.argv.slice(2));

process.stdout.write(stdout);
process.stderr.write(stderr);
// Setting `exitCode` instead of calling `process.exit()` lets piped output flush completely.
process.exitCode = exitCode;
