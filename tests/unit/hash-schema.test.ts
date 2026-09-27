import { describe, expect, test, vi } from "vitest";

import { hashSchema } from "@/core/contracts/hash-schema";
import type { JsonSchema } from "@/core/contracts/types";

describe("hashSchema", () => {
  test("hash_is_stable_across_object_key_order", () => {
    const first: JsonSchema = {
      type: "object",
      properties: {
        orderId: { type: "string" },
        total: { type: "number" },
      },
      required: ["orderId", "total"],
    };
    const reordered: JsonSchema = {
      required: ["orderId", "total"],
      properties: {
        total: { type: "number" },
        orderId: { type: "string" },
      },
      type: "object",
    };

    expect(hashSchema(first)).toBe(hashSchema(reordered));
    expect(hashSchema(first)).toMatch(/^[a-f0-9]{64}$/);
  });

  test("hash_changes_when_schema_changes", () => {
    const stringSchema: JsonSchema = { type: "string" };
    const numberSchema: JsonSchema = { type: "number" };

    expect(hashSchema(stringSchema)).not.toBe(hashSchema(numberSchema));
  });

  test("hash_does_not_depend_on_the_runtime_locale_comparator", () => {
    const first = {
      type: "object",
      properties: { z: { type: "string" }, ä: { type: "number" } },
    } satisfies JsonSchema;
    const reordered = {
      properties: { ä: { type: "number" }, z: { type: "string" } },
      type: "object",
    } satisfies JsonSchema;
    const localeCompare = vi
      .spyOn(String.prototype, "localeCompare")
      .mockReturnValue(0);

    try {
      expect(hashSchema(first)).toBe(hashSchema(reordered));
    } finally {
      localeCompare.mockRestore();
    }
  });
});
