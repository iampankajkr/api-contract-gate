import { acceptsAnything, schemaTypes, withTypes } from "./infer-schema";
import type { JsonSchema, JsonSchemaType } from "./types";

/** Keys from the schema root to a node, for example ["properties", "email"]. */
export type SchemaPointer = string[];

export type ScalarChoice = "string" | "number" | "integer" | "boolean" | "any";

export interface SchemaField {
  pointer: SchemaPointer;
  label: string;
  /** Types other than null. Empty for "any value" and for null-only fields. */
  types: JsonSchemaType[];
  nullable: boolean;
  acceptsAnything: boolean;
  /** Null for list items, which cannot be required or optional. */
  required: boolean | null;
  /** Objects, lists and mixed types keep the type found in the example. */
  canChangeType: boolean;
}

export interface FieldChange {
  required?: boolean;
  nullable?: boolean;
  type?: ScalarChoice;
}

const SIMPLE_NAME = /^[\p{L}_$][\p{L}\p{N}_$-]*$/u;

function childLabel(parent: string, name: string): string {
  if (!SIMPLE_NAME.test(name)) return `${parent}[${JSON.stringify(name)}]`;
  return parent ? `${parent}.${name}` : name;
}

/** Writes a location the way code does: items[0].quantity. */
export function fieldLabel(segments: (string | number)[]): string {
  return segments.reduce<string>(
    (label, segment) =>
      typeof segment === "number"
        ? `${label}[${segment}]`
        : childLabel(label, segment),
    "",
  );
}

export function listFields(schema: JsonSchema): SchemaField[] {
  const fields: SchemaField[] = [];

  function add(
    node: JsonSchema,
    pointer: SchemaPointer,
    label: string,
    required: boolean | null,
  ) {
    const types = schemaTypes(node).filter((type) => type !== "null");
    fields.push({
      pointer,
      label,
      types,
      nullable: schemaTypes(node).includes("null"),
      acceptsAnything: acceptsAnything(node),
      required,
      canChangeType:
        types.length === 0 ||
        (types.length === 1 && types[0] !== "object" && types[0] !== "array"),
    });
    visit(node, pointer, label);
  }

  function visit(node: JsonSchema, pointer: SchemaPointer, label: string) {
    const required = new Set(node.required);
    for (const [name, child] of Object.entries(node.properties ?? {})) {
      add(
        child,
        [...pointer, "properties", name],
        childLabel(label, name),
        required.has(name),
      );
    }
    if (node.items) {
      add(node.items, [...pointer, "items"], `${label}[]`, null);
    }
  }

  visit(schema, [], "");
  return fields;
}

function nodeAt(schema: JsonSchema, pointer: SchemaPointer): JsonSchema {
  let node: unknown = schema;
  for (const key of pointer) {
    node = (node as Record<string, unknown>)[key];
  }
  return node as JsonSchema;
}

export function updateField(
  schema: JsonSchema,
  pointer: SchemaPointer,
  change: FieldChange,
): JsonSchema {
  const next = structuredClone(schema);
  const current = nodeAt(next, pointer);
  let types = schemaTypes(current);

  if (change.type === "any") {
    types = [];
  } else if (change.type) {
    types = types.includes("null") ? [change.type, "null"] : [change.type];
  }
  if (change.nullable !== undefined && types.length > 0) {
    types = types.filter((type) => type !== "null");
    if (change.nullable) types.push("null");
  }

  const parentKey = pointer[pointer.length - 1];
  const parent = nodeAt(next, pointer.slice(0, -1)) as Record<
    string,
    JsonSchema
  >;
  parent[parentKey] = withTypes(current, types);

  if (change.required !== undefined) {
    const owner = nodeAt(next, pointer.slice(0, -2));
    const required = new Set(owner.required);
    if (change.required) required.add(parentKey);
    else required.delete(parentKey);
    // Keep declaration order so toggling a rule twice restores the same hash.
    owner.required = Object.keys(owner.properties ?? {}).filter((key) =>
      required.has(key),
    );
  }

  return next;
}

/**
 * Re-inferring from an edited example would silently drop choices such as
 * "optional". This keeps them for every field that still exists.
 */
export function carryRules(previous: JsonSchema, next: JsonSchema): JsonSchema {
  if (acceptsAnything(next)) return previous;

  const previousTypes = schemaTypes(previous);
  let types = schemaTypes(next);
  const isScalar = !next.properties && !next.items;

  if (acceptsAnything(previous)) return isScalar ? {} : next;

  if (types.length === 1 && types[0] === "null") {
    return withTypes(previous, [...previousTypes, "null"]);
  }
  if (previousTypes.includes("null")) types = [...types, "null"];
  if (previousTypes.includes("number")) {
    types = types.map((type) => (type === "integer" ? "number" : type));
  }

  const merged = withTypes(next, types);

  if (previous.properties && next.properties) {
    const before = previous.properties;
    const wasRequired = new Set(previous.required);
    merged.properties = Object.fromEntries(
      Object.entries(next.properties).map(([name, child]) => [
        name,
        Object.hasOwn(before, name) ? carryRules(before[name], child) : child,
      ]),
    );
    merged.required = (next.required ?? []).filter(
      (name) => !Object.hasOwn(before, name) || wasRequired.has(name),
    );
  }
  if (previous.items && next.items) {
    merged.items = carryRules(previous.items, next.items);
  }

  return merged;
}
