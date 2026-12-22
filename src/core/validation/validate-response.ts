import Ajv2020 from "ajv/dist/2020.js";

import type {
  JsonSchema,
  ValidationMismatch,
} from "@/core/contracts/types";
import { collectMismatches } from "@/core/validation/collect-mismatches";

/** A wrong list can fail once per item, so reports keep only the first ones. */
export const MAX_STORED_MISMATCHES = 100;

export function validateResponse(
  schema: JsonSchema,
  body: unknown,
): { valid: boolean; mismatches: ValidationMismatch[]; mismatchCount: number } {
  // Ajv caches every compiled schema for the life of the instance. Each run
  // parses its schema from storage, so a shared instance would never free one.
  const ajv = new Ajv2020({
    allowUnionTypes: true,
    // Without this, a missing field named "constructor" counts as present.
    ownProperties: true,
    strict: true,
  });
  const validate = ajv.compile(schema);

  // Ajv alone decides whether the response passes. It stops at the first
  // problem, and the complete list comes from the bounded collector.
  if (validate(body)) return { valid: true, mismatches: [], mismatchCount: 0 };

  const found = collectMismatches(schema, body, MAX_STORED_MISMATCHES);
  if (found.mismatchCount > 0) return { valid: false, ...found };

  const [error] = validate.errors ?? [];
  return {
    valid: false,
    mismatchCount: 1,
    mismatches: [
      {
        path: error?.instancePath || "/",
        keyword: error?.keyword ?? "unknown",
        message: error?.message ?? "failed validation",
        expected: "a value that follows the contract",
        actual: "a different value",
      },
    ],
  };
}
