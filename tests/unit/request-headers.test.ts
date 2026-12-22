import { describe, expect, test } from "vitest";

import { checkHeaders, parseHeaderLines } from "@/core/http/request-headers";

describe("request headers", () => {
  test("parses_lines_and_keeps_colons_in_values", () => {
    expect(
      parseHeaderLines("Authorization: Bearer a:b\r\n\n X-Tenant :  42 "),
    ).toEqual({ Authorization: "Bearer a:b", "X-Tenant": "42" });
  });

  test.each(["no separator", ": value", "Bad Name: x"])(
    "refuses_line_%j",
    (line) => {
      expect(() => parseHeaderLines(line)).toThrow();
    },
  );

  test("refuses_headers_the_client_manages", () => {
    expect(() => checkHeaders({ "Content-Length": "5" })).toThrow(
      "set automatically",
    );
  });

  test("does_not_repeat_a_refused_value", () => {
    expect(() =>
      checkHeaders({ Authorization: "secret\r\nX-Injected: 1" }),
    ).toThrow(/^The value of the Authorization header is not valid\.$/);
  });
});
