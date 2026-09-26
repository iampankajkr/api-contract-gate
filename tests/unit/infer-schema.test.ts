import { describe, expect, test } from "vitest";
import { inferSchema } from "@/core/contracts/infer-schema";

describe("inferSchema", () => {
  test("infers_nested_required_object_properties", () => {
    const schema = inferSchema({
      orderId: "ORD-1001",
      total: 129.99,
      customer: { email: "buyer@example.com" },
    });

    expect(schema).toEqual({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        orderId: { type: "string" },
        total: { type: "number" },
        customer: {
          type: "object",
          properties: { email: { type: "string" } },
          required: ["email"],
          additionalProperties: true,
        },
      },
      required: ["orderId", "total", "customer"],
      additionalProperties: true,
    });
  });

  test("infers_array_items_from_first_value", () => {
    const schema = inferSchema({ items: [{ productId: "SKU-1", quantity: 2 }] });

    expect(schema).toMatchObject({
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              productId: { type: "string" },
              quantity: { type: "integer" },
            },
            required: ["productId", "quantity"],
          },
        },
      },
    });
  });

  test("infers_empty_array_with_unconstrained_items", () => {
    const schema = inferSchema({ items: [] });

    expect(schema).toMatchObject({
      properties: {
        items: { type: "array", items: {} },
      },
    });
  });

  test("infers_null_without_throwing", () => {
    const schema = inferSchema({ note: null });

    expect(schema).toMatchObject({
      properties: {
        note: { type: "null" },
      },
    });
  });
});
