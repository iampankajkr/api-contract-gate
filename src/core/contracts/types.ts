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
  path: string;
  keyword: string;
  message: string;
  expected: string;
  actual: string;
}

export interface ContractRevision {
  id: string;
  contractId: string;
  revision: number;
  expected: JsonValue;
  schema: JsonSchema;
  schemaHash: string;
  createdAt: string;
}

export interface CreateContractInput {
  name: string;
  ticketReference?: string;
  expected: JsonValue;
  schema: JsonSchema;
}

export interface Contract {
  id: string;
  name: string;
  ticketReference: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContractWithRevision extends Contract {
  currentRevision: ContractRevision;
}

export type ContractWithCurrentRevision = ContractWithRevision;

export interface ContractSummary extends Contract {
  currentRevisionNumber: number;
  currentSchemaHash: string;
  /** Latest run against the current revision, or null when it has not been tested. */
  lastRun: { status: ValidationStatus; createdAt: string } | null;
}

export interface SaveRunInput {
  contractId: string;
  revisionId: string;
  targetUrl: string;
  status: ValidationStatus;
  httpStatus?: number | null;
  durationMs: number;
  mismatches?: ValidationMismatch[];
  /** Total found, which can exceed the number of stored mismatches. */
  mismatchCount?: number;
  /** Plain-language reason for a run that never reached contract checking. */
  detail?: string | null;
  /** Names only. Header values can be credentials and are never stored. */
  headerNames?: string[];
}

export interface ValidationRun {
  id: string;
  contractId: string;
  revisionId: string;
  schemaHash: string;
  targetUrl: string;
  status: ValidationStatus;
  httpStatus: number | null;
  durationMs: number;
  mismatches: ValidationMismatch[];
  mismatchCount: number;
  detail: string | null;
  headerNames: string[];
  createdAt: string;
}

export interface ValidationRunWithContract extends ValidationRun {
  contractName: string;
  revisionNumber: number;
  isCurrent: boolean;
  schema: JsonSchema;
}

export interface ValidationRunSummary {
  id: string;
  targetUrl: string;
  status: ValidationStatus;
  mismatchCount: number;
  revisionNumber: number;
  createdAt: string;
}
