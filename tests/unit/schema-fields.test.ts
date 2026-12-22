import { describe, expect, test } from "vitest";

import { hashSchema } from "@/core/contracts/hash-schema";
import { inferSchema } from "@/core/contracts/infer-schema";
import { parseContractSchema } from "@/core/contracts/parse-contract";
import {
  carryRules,
  listFields,
  updateField,
} from "@/core/contracts/schema-fields";
import type { JsonSchema, JsonValue } from "@/core/contracts/types";
import { validateResponse } from "@/core/validation/validate-response";

function pointerOf(schema: JsonSchema, label: string) {
  const field = listFields(schema).find((entry) => entry.label === label);
  if (!field) throw new Error(`No field ${label}`);
  return field.pointer;
}

function passes(schema: JsonSchema, value: JsonValue) {
  return validateResponse(schema, value).valid;
}

describe("field rules", () => {
  test("lists_nested_fields_with_readable_names", () => {
    const schema = inferSchema({
      customer: { email: "a@example.com" },
      items: [{ sku: "A" }],
      "odd name": null,
    });

    expect(listFields(schema).map(({ label }) => label)).toEqual([
      "customer",
      "customer.email",
      "items",
      "items[]",
      "items[].sku",
      '["odd name"]',
    ]);
  });

  test("optional_and_nullable_rules_change_what_passes", () => {
    const schema = inferSchema({ id: 1, email: "a@example.com" });
    const pointer = pointerOf(schema, "email");
    const optional = updateField(schema, pointer, { required: false });
    const nullable = updateField(schema, pointer, { nullable: true });

    expect(passes(schema, { id: 1 })).toBe(false);
    expect(passes(optional, { id: 1 })).toBe(true);
    expect(passes(optional, { id: 1, email: null })).toBe(false);
    expect(passes(nullable, { id: 1, email: null })).toBe(true);
    expect(passes(nullable, { id: 1 })).toBe(false);
  });

  test("toggling_a_rule_back_restores_the_same_fingerprint", () => {
    const schema = inferSchema({ a: 1, b: "x", c: true });
    const pointer = pointerOf(schema, "a");
    const restored = updateField(
      updateField(schema, pointer, { required: false, nullable: true }),
      pointer,
      { required: true, nullable: false },
    );

    expect(hashSchema(restored)).toBe(hashSchema(schema));
  });

  test("types_can_be_widened", () => {
    const schema = inferSchema({ price: 50, note: null });
    const price = updateField(schema, pointerOf(schema, "price"), {
      type: "number",
    });
    const note = updateField(price, pointerOf(price, "note"), {
      type: "string",
    });
    const anything = updateField(note, pointerOf(note, "note"), { type: "any" });

    expect(passes(schema, { price: 49.5, note: null })).toBe(false);
    expect(passes(note, { price: 49.5, note: "x" })).toBe(true);
    expect(passes(note, { price: 49.5, note: null })).toBe(true);
    expect(passes(anything, { price: 1, note: [1] })).toBe(true);
  });

  test("editing_the_example_keeps_earlier_choices", () => {
    let schema = inferSchema({ id: 1, price: 5, tags: ["a"], meta: { a: 1 } });
    schema = updateField(schema, pointerOf(schema, "id"), { required: false });
    schema = updateField(schema, pointerOf(schema, "price"), { type: "number" });
    schema = updateField(schema, pointerOf(schema, "meta.a"), { nullable: true });

    const next = carryRules(
      schema,
      inferSchema({ id: 2, price: 6, tags: [], meta: { a: 2 }, added: true }),
    );

    expect(next.required).toEqual(["price", "tags", "meta", "added"]);
    expect(
      passes(next, { price: 1.5, tags: ["x"], meta: { a: null }, added: false }),
    ).toBe(true);
    expect(
      passes(next, { price: 1, tags: [1], meta: { a: 1 }, added: true }),
    ).toBe(false);
  });
});

describe("array inference", () => {
  test("combines_every_item_instead_of_trusting_the_first", () => {
    const schema = inferSchema([
      { id: 1, price: 10, note: "x" },
      { id: 2, price: 9.99, note: null, badge: "new" },
      { id: 3, price: 5, note: "y" },
    ]);

    expect(schema.items).toEqual({
      type: "object",
      properties: {
        id: { type: "integer" },
        price: { type: "number" },
        note: { type: ["string", "null"] },
        badge: { type: "string" },
      },
      required: ["id", "price", "note"],
      additionalProperties: true,
    });
  });

  test.each<[string, JsonValue]>([
    ["mixed scalars", [1, "a", null]],
    ["nested lists", [[], [1], [1.5]]],
    ["objects and null", [{ a: 1 }, null]],
    ["objects and lists", [{ a: 1 }, [2]]],
    ["scalar root", 5],
  ])("an_example_always_satisfies_its_own_contract: %s", (_name, value) => {
    const schema = inferSchema(value);

    expect(validateResponse(schema, value).mismatches).toEqual([]);
    expect(parseContractSchema(schema)).toEqual({ ok: true, value: schema });
  });
});

describe("contract schema input", () => {
  test.each<[string, unknown]>([
    ["pattern", { type: "string", pattern: "(a+)+$" }],
    ["$ref", { $ref: "https://example.com/schema" }],
    ["unknown type", { type: "date" }],
    ["empty type list", { type: [] }],
    ["properties without object", { type: "string", properties: {} }],
    ["items without array", { type: "object", items: {} }],
    ["wrong required", { type: "object", required: [1] }],
    ["not an object", null],
  ])("refuses_%s", (_name, schema) => {
    expect(parseContractSchema(schema).ok).toBe(false);
  });
});
