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
}

export interface ContractRevision {
  id: string;
  projectId: string;
  revision: number;
  example: JsonValue;
  schema: JsonSchema;
  schemaHash: string;
  createdAt: string;
}
