import { describe, expect, test } from "vitest";

import { checkHeaders } from "@/core/http/request-headers";

describe("request headers", () => {
  test("accepts_names_and_values_as_they_are", () => {
    const headers = { Authorization: "Bearer a:b", "X-Tenant": "42" };

    expect(checkHeaders(headers)).toEqual(headers);
    expect(checkHeaders(undefined)).toEqual({});
  });

  test.each([{ "Bad Name": "x" }, { "": "x" }, ["x"], { Accept: 1 }])(
    "refuses_%j",
    (headers) => {
      expect(() => checkHeaders(headers)).toThrow();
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
