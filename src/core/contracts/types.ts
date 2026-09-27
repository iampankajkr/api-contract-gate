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
  type?: JsonSchemaType;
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
  | "parse_failed";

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
}

export interface SaveRunInput {
  contractId: string;
  revisionId: string;
  targetUrl: string;
  status: ValidationStatus;
  httpStatus?: number | null;
  durationMs: number;
  mismatches?: ValidationMismatch[];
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
  createdAt: string;
}

export interface ValidationRunWithContract extends ValidationRun {
  contractName: string;
  revisionNumber: number;
  isCurrent: boolean;
}
