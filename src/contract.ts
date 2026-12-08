/**
 * Version of the JSON response contract.
 *
 * It is incremented only for breaking changes: removing or renaming a field, or changing its type or
 * meaning. New fields and new error codes may be added without incrementing it.
 */
export const SCHEMA_VERSION = 1;

export type ErrorCode = 'UNKNOWN_COMMAND' | 'UNKNOWN_OPTION' | 'INVALID_ARGUMENT';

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
