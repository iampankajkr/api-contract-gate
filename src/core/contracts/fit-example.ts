import { schemaTypes } from "@/core/contracts/infer-schema";
import type { JsonSchema, JsonSchemaType, JsonValue } from "@/core/contracts/types";
import { matchesType } from "@/core/validation/collect-mismatches";

/** Keeps the meaning of the old value where the new type allows it. */
function convert(value: JsonValue, type: JsonSchemaType): JsonValue {
  const isScalar = value !== null && typeof value !== "object";
  switch (type) {
    case "null":
      return null;
    case "string":
      return isScalar ? String(value) : "string";
    case "boolean":
      return value !== "false" && value !== 0;
    case "integer":
    case "number": {
      const number = isScalar ? Number(value) : 0;
      if (!Number.isFinite(number)) return 0;
      return type === "integer" ? Math.trunc(number) : number;
    }
    default:
      return value;
  }
}

/**
 * Changes the values of an example that break a rule, so that a type can be
 * chosen without editing the example by hand. Returns the same object when
 * everything fits.
 */
export function fitExample(value: JsonValue, schema: JsonSchema): JsonValue {
  const types = schemaTypes(schema);
  if (types.length > 0 && !types.some((type) => matchesType(value, type))) {
    return convert(value, types[0]);
  }
  if (value === null || typeof value !== "object") return value;

  if (Array.isArray(value)) {
    const { items } = schema;
    if (!items) return value;
    const fitted = value.map((item) => fitExample(item, items));
    return fitted.some((item, index) => item !== value[index]) ? fitted : value;
  }

  const properties = schema.properties ?? {};
  const fitted = Object.entries(value).map(([name, child]) => [
    name,
    Object.hasOwn(properties, name) ? fitExample(child, properties[name]) : child,
  ] as const);
  return fitted.some(([name, child]) => child !== value[name])
    ? Object.fromEntries(fitted)
    : value;
}
