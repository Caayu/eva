import { accessSync, constants, opendirSync, statSync } from 'node:fs';
import type { Environment } from './contract.js';
import { EvaError, quotePath, toPathError } from './errors.js';

/** Throws unless `path` is a directory that can be listed and entered. Nothing in it is read. */
function assertWorkspace(path: string): void {
  try {
    if (!statSync(path).isDirectory()) {
      throw new EvaError(
        'WORKSPACE_NOT_DIRECTORY',
        `Workspace is not a directory: ${quotePath(path)}`,
      );
    }
    // Opening the directory detects denials that `access` misses, such as Windows ACLs.
    opendirSync(path).closeSync();
    accessSync(path, constants.X_OK);
  } catch (error) {
    if (error instanceof EvaError) {
      throw error;
    }
    toPathError(error, 'workspace', path, {
      notFound: 'WORKSPACE_NOT_FOUND',
      unreadable: 'WORKSPACE_UNREADABLE',
    });
  }
}

/**
 * Describes where EVA is running. Both paths must be absolute. Environment variables are not read.
 */
export function resolveEnvironment(workingDirectory: string, workspace: string): Environment {
  assertWorkspace(workspace);

  return {
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.versions.node,
    workingDirectory,
    workspace,
  };
}
