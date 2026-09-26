import Ajv2020, { type ErrorObject } from "ajv/dist/2020.js";

import type {
  JsonSchema,
  ValidationMismatch,
} from "@/core/contracts/types";

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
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
  return {
    path: mismatchPath(error),
    keyword: error.keyword,
    message: error.message ?? "failed validation",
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
