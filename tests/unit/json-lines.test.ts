import { describe, expect, test } from "vitest";

import type { JsonValue } from "@/core/contracts/types";
import { counterpart, jsonLines } from "@/core/json/json-lines";

function print(value: JsonValue): string {
  return jsonLines(value)
    .lines.map(({ depth, name, text, comma }) =>
      [
        "  ".repeat(depth),
        name === undefined ? "" : `${JSON.stringify(name)}: `,
        text,
        comma ? "," : "",
      ].join(""),
    )
    .join("\n");
}

describe("jsonLines", () => {
  test.each<[string, JsonValue]>([
    ["nested values", { a: [1, { b: null }, []], "c/d": {}, e: "x\n\"y\"" }],
    ["a list", [true, [false]]],
    ["a single value", "text"],
  ])("formats_%s_like_JSON_stringify", (_name, value) => {
    expect(print(value)).toBe(JSON.stringify(value, null, 2));
  });

  test("adds_a_line_for_each_missing_field_inside_its_parent", () => {
    const { lines } = jsonLines(
      { user: {}, id: 1 },
      { missing: ["/user/a~1b", "/total"] },
    );

    expect(
      lines.map(({ pointer, missing }) => (missing ? `missing ${pointer}` : pointer)),
    ).toEqual(["", "/user", "missing /user/a~1b", "/user", "/id", "missing /total", ""]);
    expect(lines[2].name).toBe("a/b");
  });

  test("stops_at_the_limit", () => {
    const result = jsonLines(Array.from({ length: 50 }, () => 1), { limit: 10 });

    expect(result.lines).toHaveLength(10);
    expect(result.truncated).toBe(true);
    expect(jsonLines([1], { limit: 3 }).truncated).toBe(false);
  });

  test("survives_very_deep_responses", () => {
    const deep = JSON.parse("[".repeat(5_000) + "]".repeat(5_000)) as JsonValue;

    expect(jsonLines(deep).lines.length).toBeLessThan(200);
  });
});

describe("counterpart", () => {
  const example = { "a/b": { id: 1 }, items: [{ id: 1 }, { id: 2 }] };

  test.each([
    ["/items/1/id", "/items/1/id"],
    ["/items/9/id", "/items/0/id"],
    ["/a~1b/id", "/a~1b/id"],
    ["", ""],
  ])("maps_%j_to_%j", (pointer, result) => {
    expect(counterpart(example, pointer)).toBe(result);
  });
});
