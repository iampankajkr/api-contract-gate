import type { JsonSchema, JsonSchemaType, JsonValue } from "./types";

export const MAX_JSON_DEPTH = 40;

const SCHEMA_TYPES = new Set<JsonSchemaType>([
  "array",
  "boolean",
  "integer",
  "null",
  "number",
  "object",
  "string",
]);

export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

function isDeeperThan(value: JsonValue, limit: number): boolean {
  if (value === null || typeof value !== "object") return false;
  if (limit === 0) return true;
  return Object.values(value).some((child) => isDeeperThan(child, limit - 1));
}

/** Reads a response that someone typed or pasted. */
export function parseJsonText(
  text: string,
  whenEmpty = "Paste the response you expect.",
): Parsed<JsonValue> {
  if (!text.trim()) return { ok: false, message: whenEmpty };

  let value: JsonValue;
  try {
    value = JSON.parse(text.trim()) as JsonValue;
  } catch (error) {
    const reason = error instanceof Error ? ` ${error.message}` : "";
    return { ok: false, message: `This is not valid JSON.${reason}` };
  }

  if (isDeeperThan(value, MAX_JSON_DEPTH)) {
    return {
      ok: false,
      message: `The response is nested more than ${MAX_JSON_DEPTH} levels deep.`,
    };
  }
  return { ok: true, value };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Accepts only the JSON Schema keywords this app produces. Anything else,
 * such as `pattern` or `$ref`, is refused before it reaches the validator.
 */
export function parseContractSchema(input: unknown): Parsed<JsonSchema> {
  function fail(path: string, message: string): never {
    throw new Error(`Schema ${path || "root"} ${message}`);
  }

  function visit(node: unknown, path: string, depth: number): JsonSchema {
    if (!isRecord(node)) return fail(path, "must be an object");
    if (depth > MAX_JSON_DEPTH + 1) return fail(path, "is nested too deeply");

    const result: JsonSchema = {};
    for (const [key, value] of Object.entries(node)) {
      switch (key) {
        case "$schema":
          if (
            depth > 0 ||
            value !== "https://json-schema.org/draft/2020-12/schema"
          ) {
            fail(path, "must use JSON Schema draft 2020-12");
          }
          result.$schema = "https://json-schema.org/draft/2020-12/schema";
          break;
        case "type": {
          const types: unknown[] = Array.isArray(value) ? value : [value];
          if (
            types.length === 0 ||
            new Set(types).size !== types.length ||
            !types.every((type) => SCHEMA_TYPES.has(type as JsonSchemaType))
          ) {
            fail(path, "has an unknown type");
          }
          result.type = value as JsonSchema["type"];
          break;
        }
        case "properties":
          if (!isRecord(value)) return fail(path, "has invalid properties");
          result.properties = Object.fromEntries(
            Object.entries(value).map(([name, child]) => [
              name,
              visit(child, `${path}/${name}`, depth + 1),
            ]),
          );
          break;
        case "required":
          if (
            !Array.isArray(value) ||
            new Set(value).size !== value.length ||
            !value.every((name) => typeof name === "string")
          ) {
            fail(path, "has an invalid required list");
          }
          result.required = value as string[];
          break;
        case "items":
          result.items = visit(value, `${path}/items`, depth + 1);
          break;
        case "additionalProperties":
          if (typeof value !== "boolean") {
            fail(path, "must set additionalProperties to true or false");
          }
          result.additionalProperties = value as boolean;
          break;
        default:
          fail(path, `uses an unsupported keyword: ${key}`);
      }
    }

    const types = Array.isArray(result.type) ? result.type : [result.type];
    if (
      (result.properties ||
        result.required ||
        result.additionalProperties !== undefined) &&
      !types.includes("object")
    ) {
      fail(path, "describes properties but is not an object");
    }
    if (result.items && !types.includes("array")) {
      fail(path, "describes items but is not an array");
    }
    return result;
  }

  try {
    return { ok: true, value: visit(input, "", 0) };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Schema is not valid",
    };
  }
}
