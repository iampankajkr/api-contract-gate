import { describe, expect, test } from "vitest";

import { fitExample } from "@/core/contracts/fit-example";
import { inferSchema } from "@/core/contracts/infer-schema";
import {
  listFields,
  updateField,
  type ScalarChoice,
} from "@/core/contracts/schema-fields";
import type { JsonValue } from "@/core/contracts/types";
import { validateResponse } from "@/core/validation/validate-response";

function choose(example: JsonValue, label: string, type: ScalarChoice) {
  const schema = inferSchema(example);
  const field = listFields(schema).find((entry) => entry.label === label)!;
  return updateField(schema, field.pointer, { type });
}

describe("fitExample", () => {
  test.each<[JsonValue, ScalarChoice, JsonValue]>([
    ["success", "boolean", true],
    ["false", "boolean", false],
    [0, "boolean", false],
    ["success", "integer", 0],
    ["12.5", "number", 12.5],
    [12.5, "integer", 12],
    [true, "string", "true"],
    [7, "number", 7],
    ["success", "any", "success"],
    [null, "string", null],
  ])("turns_%j_into_a_%s", (value, type, result) => {
    const schema = choose({ status: value }, "status", type);

    expect(fitExample({ status: value }, schema)).toEqual({ status: result });
  });

  test("changes_every_item_of_a_list_and_nothing_else", () => {
    const example: JsonValue = { items: [{ id: 1, tag: "a" }, { id: 2 }], total: 1.5 };
    const schema = choose(example, "items[].id", "string");
    const fitted = fitExample(example, schema);

    expect(fitted).toEqual({
      items: [{ id: "1", tag: "a" }, { id: "2" }],
      total: 1.5,
    });
    expect(validateResponse(schema, fitted).valid).toBe(true);
  });

  test("replaces_null_when_it_is_no_longer_allowed", () => {
    const schema = inferSchema({ note: "x" });

    expect(fitExample({ note: null }, schema)).toEqual({ note: "string" });
  });

  test("returns_the_same_example_when_it_fits", () => {
    const example = { a: [1, { b: null }], "odd name": {} };

    expect(fitExample(example, inferSchema(example))).toBe(example);
  });
});
