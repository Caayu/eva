/**
 * Version of the JSON response contract.
 *
 * It is incremented only for breaking changes: removing or renaming a field, or changing its type or
 * meaning. New fields and new error codes may be added without incrementing it.
 */
export const SCHEMA_VERSION = 1;

export type ErrorCode =
  | 'UNKNOWN_COMMAND'
  | 'UNKNOWN_OPTION'
  | 'INVALID_ARGUMENT'
  | 'CONFIG_NOT_FOUND'
  | 'CONFIG_UNREADABLE'
  | 'CONFIG_INVALID'
  | 'WORKSPACE_NOT_FOUND'
  | 'WORKSPACE_NOT_DIRECTORY'
  | 'WORKSPACE_UNREADABLE';

export interface ErrorDetail {
  /** Stable identifier intended for programs. */
  readonly code: ErrorCode;
  /** Explanation intended for humans. The wording is not part of the contract. */
  readonly message: string;
}

export interface SuccessResponse<Data> {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly ok: true;
  readonly data: Data;
}

export interface ErrorResponse {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly ok: false;
  readonly error: ErrorDetail;
}

export type CliResponse<Data> = SuccessResponse<Data> | ErrorResponse;

/** Payload of `eva version --json`. */
export interface VersionData {
  readonly name: 'eva';
  readonly version: string;
}

/** Where EVA is running. Paths are absolute. */
export interface Environment {
  /** `process.platform`, such as `linux`, `darwin` or `win32`. */
  readonly platform: string;
  /** `process.arch`, such as `x64` or `arm64`. */
  readonly arch: string;
  /** Node.js version without the leading `v`. */
  readonly nodeVersion: string;
  /** Directory EVA was started in. */
  readonly workingDirectory: string;
  /** Selected workspace directory. */
  readonly workspace: string;
}

/** Where an effective setting came from. */
export type ValueSource = 'cli' | 'config' | 'default';

/** Payload of `eva config --json`. */
export interface ConfigData {
  readonly environment: Environment;
  /** Absolute path of the loaded configuration file, or `null` if none was requested. */
  readonly configFile: string | null;
  readonly sources: {
    readonly workspace: ValueSource;
  };
}
