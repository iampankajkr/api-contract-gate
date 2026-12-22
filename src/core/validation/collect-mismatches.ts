import { schemaTypes } from "@/core/contracts/infer-schema";
import type {
  JsonSchema,
  JsonSchemaType,
  ValidationMismatch,
} from "@/core/contracts/types";

export function escapeJsonPointer(segment: string): string {
  return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}

export function jsonType(value: unknown): JsonSchemaType {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") {
    return Number.isInteger(value) ? "integer" : "number";
  }
  return typeof value as JsonSchemaType;
}

function matchesType(value: unknown, type: JsonSchemaType): boolean {
  const actual = jsonType(value);
  if (type === "number") {
    return typeof value === "number" && Number.isFinite(value);
  }
  return actual === type;
}

/**
 * Lists every way a response breaks the contract, for the keywords contracts
 * can contain. All problems are counted but only the first `limit` are built:
 * a response of a few megabytes can hold millions of them, and creating an
 * object for each one, as Ajv does, can use up the memory of the process.
 */
export function collectMismatches(
  schema: JsonSchema,
  body: unknown,
  limit: number,
): { mismatches: ValidationMismatch[]; mismatchCount: number } {
  const mismatches: ValidationMismatch[] = [];
  let mismatchCount = 0;

  function record(build: () => ValidationMismatch) {
    mismatchCount += 1;
    if (mismatches.length < limit) mismatches.push(build());
  }

  // Segments are joined only when a problem is recorded.
  const segments: (string | number)[] = [];
  const pathTo = (...extra: string[]) =>
    [...segments, ...extra]
      .map((segment) => `/${escapeJsonPointer(String(segment))}`)
      .join("") || "/";

  function visit(node: JsonSchema, value: unknown) {
    const types = schemaTypes(node);
    if (types.length > 0 && !types.some((type) => matchesType(value, type))) {
      const expected = types.join(" or ");
      record(() => ({
        path: pathTo(),
        keyword: "type",
        message: `must be ${expected}`,
        expected,
        actual: jsonType(value),
      }));
    }

    if (Array.isArray(value)) {
      const { items } = node;
      if (!items) return;
      value.forEach((item, index) => {
        segments.push(index);
        visit(items, item);
        segments.pop();
      });
      return;
    }
    if (value === null || typeof value !== "object") return;

    for (const name of node.required ?? []) {
      if (Object.hasOwn(value, name)) continue;
      record(() => ({
        path: pathTo(name),
        keyword: "required",
        message: `must have required property '${name}'`,
        expected: "property to be present",
        actual: "missing",
      }));
    }

    const properties = node.properties ?? {};
    for (const name of Object.keys(properties)) {
      if (!Object.hasOwn(value, name)) continue;
      segments.push(name);
      visit(properties[name], (value as Record<string, unknown>)[name]);
      segments.pop();
    }

    if (node.additionalProperties === false) {
      for (const name of Object.keys(value)) {
        if (Object.hasOwn(properties, name)) continue;
        record(() => ({
          path: pathTo(name),
          keyword: "additionalProperties",
          message: "must NOT have additional properties",
          expected: "no extra field",
          actual: jsonType((value as Record<string, unknown>)[name]),
        }));
      }
    }
  }

  visit(schema, body);
  return { mismatches, mismatchCount };
}
