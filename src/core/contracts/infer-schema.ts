import type { JsonSchema, JsonValue } from "./types";

const DRAFT_2020_12 = "https://json-schema.org/draft/2020-12/schema" as const;

function inferNode(value: JsonValue): JsonSchema {
  if (value === null) {
    return { type: "null" };
  }

  if (Array.isArray(value)) {
    return {
      type: "array",
      items: value.length > 0 ? inferNode(value[0]) : {},
    };
  }

  if (typeof value === "object") {
    const entries = Object.entries(value);

    return {
      type: "object",
      properties: Object.fromEntries(
        entries.map(([key, child]) => [key, inferNode(child)]),
      ),
      required: entries.map(([key]) => key),
      additionalProperties: true,
    };
  }

  if (typeof value === "number") {
    return { type: Number.isInteger(value) ? "integer" : "number" };
  }

  if (typeof value === "string") {
    return { type: "string" };
  }

  return { type: "boolean" };
}

export function inferSchema(value: JsonValue): JsonSchema {
  return {
    $schema: DRAFT_2020_12,
    ...inferNode(value),
  };
}
