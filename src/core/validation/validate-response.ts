import Ajv2020, { type ErrorObject } from "ajv/dist/2020.js";

import type {
  JsonSchema,
  ValidationMismatch,
} from "@/core/contracts/types";

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  verbose: true,
});

function escapeJsonPointer(segment: string): string {
  return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}

function mismatchPath(error: ErrorObject): string {
  if (error.keyword === "required") {
    const missingProperty = (error.params as { missingProperty: string })
      .missingProperty;
    return `${error.instancePath}/${escapeJsonPointer(missingProperty)}`;
  }

  return error.instancePath || "/";
}

function normalizeError(error: ErrorObject): ValidationMismatch {
  const evidence = mismatchEvidence(error);

  return {
    path: mismatchPath(error),
    keyword: error.keyword,
    message: error.message ?? "failed validation",
    ...evidence,
  };
}

function jsonType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number" && Number.isInteger(value)) return "integer";
  return typeof value;
}

function mismatchEvidence(
  error: ErrorObject,
): Pick<ValidationMismatch, "expected" | "actual"> {
  if (error.keyword === "required") {
    return { expected: "property to be present", actual: "missing" };
  }

  if (error.keyword === "type") {
    return {
      expected: (error.params as { type: string }).type,
      actual: jsonType(error.data),
    };
  }

  return {
    expected:
      typeof error.schema === "string"
        ? error.schema
        : JSON.stringify(error.schema ?? error.keyword),
    actual: jsonType(error.data),
  };
}

export function validateResponse(
  schema: JsonSchema,
  body: unknown,
): { valid: boolean; mismatches: ValidationMismatch[] } {
  const validate = ajv.compile(schema);
  const valid = validate(body);

  return {
    valid,
    mismatches: valid ? [] : (validate.errors ?? []).map(normalizeError),
  };
}
