import type { ApiRequest, HttpMethod } from "@/core/http/api-request";

export type JsonPrimitive = string | number | boolean | null;

export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };

export type JsonSchemaType =
  | "array"
  | "boolean"
  | "integer"
  | "null"
  | "number"
  | "object"
  | "string";

export interface JsonSchema {
  $schema?: "https://json-schema.org/draft/2020-12/schema";
  type?: JsonSchemaType | JsonSchemaType[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  additionalProperties?: boolean;
}

export type ValidationStatus =
  | "passed"
  | "contract_failed"
  | "http_failed"
  | "network_failed"
  | "parse_failed"
  | "too_large";

export interface ValidationMismatch {
  /** JSON Pointer to the field, for example /items/0/quantity. */
  path: string;
  /** The same field as people write it, for example items[0].quantity. */
  field?: string;
  keyword: string;
  message: string;
  expected: string;
  actual: string;
}

/** One saved version of the response a check expects. Never changed. */
export interface Revision {
  id: string;
  version: number;
  expected: JsonValue;
  schema: JsonSchema;
  schemaHash: string;
  createdAt: string;
}

/** A request to an API together with the response it should return. */
export interface Check {
  id: string;
  name: string;
  /** Saved without its secrets. */
  request: ApiRequest;
  createdAt: string;
  updatedAt: string;
  current: Revision;
}

export interface CheckInput {
  name: string;
  request: ApiRequest;
  expected: JsonValue;
  schema: JsonSchema;
}

export interface CheckSummary {
  id: string;
  name: string;
  method: HttpMethod;
  /** Null until the API exists or its address is known. */
  targetUrl: string | null;
  /** Latest run against the current version, or null when there is none. */
  lastRun: {
    status: ValidationStatus;
    mismatchCount: number;
    createdAt: string;
  } | null;
}

export interface RunInput {
  checkId: string;
  revisionId: string;
  method: HttpMethod;
  /** Null when the response was pasted, so no API was called. */
  targetUrl: string | null;
  status: ValidationStatus;
  httpStatus?: number | null;
  durationMs: number;
  mismatches?: ValidationMismatch[];
  /** Total found, which can exceed the number of stored mismatches. */
  mismatchCount?: number;
  /** Plain-language reason for a run that never reached the comparison. */
  detail?: string | null;
  /** Names only. Header values can be credentials and are never stored. */
  headerNames?: string[];
  responseText?: string | null;
}

export interface Run {
  id: string;
  checkId: string;
  checkName: string;
  version: number;
  /** False once the expected response has changed since this run. */
  isCurrent: boolean;
  expected: JsonValue;
  schema: JsonSchema;
  schemaHash: string;
  method: HttpMethod;
  /** Null when the response was pasted, so no API was called. */
  targetUrl: string | null;
  status: ValidationStatus;
  httpStatus: number | null;
  durationMs: number;
  mismatches: ValidationMismatch[];
  mismatchCount: number;
  detail: string | null;
  headerNames: string[];
  /** Null when there was no body, it was too large, or it is an older run. */
  responseText: string | null;
  createdAt: string;
}

export interface RunSummary {
  id: string;
  method: HttpMethod;
  /** Null when the response was pasted, so no API was called. */
  targetUrl: string | null;
  status: ValidationStatus;
  httpStatus: number | null;
  mismatchCount: number;
  version: number;
  createdAt: string;
}
