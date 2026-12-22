import { schemaTypes } from "@/core/contracts/infer-schema";
import { fieldLabel } from "@/core/contracts/schema-fields";
import type {
  JsonSchema,
  JsonSchemaType,
  ValidationMismatch,
} from "@/core/contracts/types";
import { escapeJsonPointer } from "@/core/json/pointer";

export function jsonType(value: unknown): JsonSchemaType {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") {
    return Number.isInteger(value) ? "integer" : "number";
  }
  return typeof value as JsonSchemaType;
}

export function matchesType(value: unknown, type: JsonSchemaType): boolean {
  const actual = jsonType(value);
  if (type === "number") {
    return typeof value === "number" && Number.isFinite(value);
  }
  return actual === type;
}

function describeTypes(schema: JsonSchema | undefined): string {
  return (schema && schemaTypes(schema).join(" or ")) || "any value";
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
  const locate = (...extra: string[]) => {
    const all = [...segments, ...extra];
    return {
      path:
        all.map((segment) => `/${escapeJsonPointer(String(segment))}`).join("") ||
        "/",
      field: fieldLabel(all),
    };
  };

  function visit(node: JsonSchema, value: unknown) {
    const types = schemaTypes(node);
    if (types.length > 0 && !types.some((type) => matchesType(value, type))) {
      const expected = describeTypes(node);
      record(() => ({
        ...locate(),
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
        ...locate(name),
        keyword: "required",
        message: `must have required property '${name}'`,
        expected: describeTypes(node.properties?.[name]),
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
          ...locate(name),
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
