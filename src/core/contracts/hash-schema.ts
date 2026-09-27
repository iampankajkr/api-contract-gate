import { createHash } from "node:crypto";

import type { JsonSchema } from "./types";

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([key, child]) => [key, canonicalize(child)]),
    );
  }

  return value;
}

export function hashSchema(schema: JsonSchema): string {
  const canonicalSchema = JSON.stringify(canonicalize(schema));

  return createHash("sha256").update(canonicalSchema).digest("hex");
}
