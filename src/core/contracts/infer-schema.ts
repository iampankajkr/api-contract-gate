import type { JsonSchema, JsonSchemaType, JsonValue } from "./types";

const DRAFT_2020_12 = "https://json-schema.org/draft/2020-12/schema" as const;

export function schemaTypes(schema: JsonSchema): JsonSchemaType[] {
  if (schema.type === undefined) return [];
  return Array.isArray(schema.type) ? schema.type : [schema.type];
}

/** Stores one type as a string and several as an array, with `null` last. */
export function withTypes(
  schema: JsonSchema,
  types: JsonSchemaType[],
): JsonSchema {
  const unique = [...new Set(types)];
  const ordered = [
    ...unique.filter((type) => type !== "null"),
    ...unique.filter((type) => type === "null"),
  ];
  const rest = { ...schema };
  delete rest.type;
  if (ordered.length === 0) return rest;
  return { type: ordered.length === 1 ? ordered[0] : ordered, ...rest };
}

/** An empty schema accepts every value. */
export function acceptsAnything(schema: JsonSchema): boolean {
  return schemaTypes(schema).length === 0;
}

function mergeSchemas(left: JsonSchema, right: JsonSchema): JsonSchema {
  if (acceptsAnything(left)) return right;
  if (acceptsAnything(right)) return left;

  let types = [...schemaTypes(left), ...schemaTypes(right)];
  if (types.includes("number")) {
    types = types.filter((type) => type !== "integer");
  }

  const merged: JsonSchema = {};

  if (left.properties && right.properties) {
    const properties = new Map(Object.entries(left.properties));
    for (const [key, child] of Object.entries(right.properties)) {
      const existing = properties.get(key);
      properties.set(key, existing ? mergeSchemas(existing, child) : child);
    }
    const rightRequired = new Set(right.required);
    merged.properties = Object.fromEntries(properties);
    merged.required = (left.required ?? []).filter((key) =>
      rightRequired.has(key),
    );
    merged.additionalProperties = true;
  } else if (left.properties || right.properties) {
    const source = left.properties ? left : right;
    merged.properties = source.properties;
    merged.required = source.required;
    merged.additionalProperties = true;
  }

  if (left.items && right.items) {
    merged.items = mergeSchemas(left.items, right.items);
  } else if (left.items || right.items) {
    merged.items = left.items ?? right.items;
  }

  return withTypes(merged, types);
}

function inferNode(value: JsonValue): JsonSchema {
  if (value === null) {
    return { type: "null" };
  }

  if (Array.isArray(value)) {
    return {
      type: "array",
      items: value
        .map(inferNode)
        .reduce<JsonSchema>((merged, item) => mergeSchemas(merged, item), {}),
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
