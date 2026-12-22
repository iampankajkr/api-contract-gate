import { describe, expect, test } from "vitest";

import { inferSchema } from "@/core/contracts/infer-schema";
import { validateResponse } from "@/core/validation/validate-response";

const expectedOrder = {
  orderId: "ORD-1001",
  status: "processing",
  total: 129.97,
  customer: {
    id: "CUS-42",
    name: "Asha Rao",
    email: "asha@example.com",
  },
  items: [
    {
      productId: "SKU-RED-CHAIR",
      name: "Red Chair",
      quantity: 2,
      unitPrice: 49.99,
    },
  ],
};

describe("validateResponse", () => {
  test("normalizes_missing_and_type_mismatches", () => {
    const schema = inferSchema(expectedOrder);
    const brokenOrder = {
      ...expectedOrder,
      total: "129.97",
      customer: {
        id: expectedOrder.customer.id,
        name: expectedOrder.customer.name,
      },
      items: [{ ...expectedOrder.items[0], quantity: "2" }],
    };

    const result = validateResponse(schema, brokenOrder);

    expect(result.valid).toBe(false);
    expect(result.mismatches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "/customer/email",
          keyword: "required",
          message: "must have required property 'email'",
          field: "customer.email",
          expected: "string",
          actual: "missing",
        }),
        expect.objectContaining({
          path: "/total",
          keyword: "type",
          message: "must be number",
          expected: "number",
          actual: "string",
        }),
        expect.objectContaining({
          path: "/items/0/quantity",
          field: "items[0].quantity",
          keyword: "type",
          message: "must be integer",
          expected: "integer",
          actual: "string",
        }),
      ]),
    );
  });

  test("passes_a_corrected_payload", () => {
    const result = validateResponse(inferSchema(expectedOrder), expectedOrder);

    expect(result).toMatchObject({ valid: true, mismatches: [] });
  });

  test("reports_missing_fields_that_share_a_name_with_object_built_ins", () => {
    const result = validateResponse(inferSchema({ constructor: "x" }), {});

    expect(result.mismatches.map(({ path }) => path)).toEqual(["/constructor"]);
  });

  test("keeps_the_first_mismatches_and_counts_the_rest", () => {
    const result = validateResponse(
      inferSchema(["text"]),
      Array.from({ length: 5_000 }, () => 1),
    );

    expect(result.mismatches).toHaveLength(100);
    expect(result.mismatchCount).toBe(5_000);
  });
});
