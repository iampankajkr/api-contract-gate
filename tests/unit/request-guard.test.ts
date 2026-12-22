import { describe, expect, test } from "vitest";

import { refuseRequest } from "@/server/request-guard";

function check(
  method: string,
  headers: Record<string, string>,
  allowedHosts?: string,
) {
  return (
    refuseRequest({ method, headers: new Headers(headers) }, allowedHosts ?? "")
      ?.code ?? null
  );
}

const json = { "content-type": "application/json" };

describe("refuseRequest", () => {
  test.each(["localhost:3000", "127.0.0.1:3000", "[::1]:3000", "LOCALHOST"])(
    "allows_local_host_%s",
    (host) => {
      expect(check("GET", { host })).toBeNull();
      expect(check("POST", { host, ...json })).toBeNull();
    },
  );

  test.each(["evil.example", "localhost.evil.example", "192.168.1.5:3000", ""])(
    "refuses_unknown_host_%j",
    (host) => {
      expect(check("GET", { host })).toBe("HOST_NOT_ALLOWED");
    },
  );

  test("allows_configured_hosts", () => {
    expect(
      check("GET", { host: "gate.internal:3000" }, "a.internal, Gate.internal"),
    ).toBeNull();
  });

  test.each(["https://evil.example", "http://localhost:4000", "null"])(
    "refuses_writes_from_origin_%s",
    (origin) => {
      const headers = { host: "localhost:3000", origin, ...json };
      expect(check("POST", headers)).toBe("CROSS_ORIGIN_REQUEST");
      expect(check("DELETE", headers)).toBe("CROSS_ORIGIN_REQUEST");
    },
  );

  test("allows_writes_from_the_app_itself", () => {
    const headers = { host: "localhost:3000", origin: "http://localhost:3000" };
    expect(check("POST", { ...headers, ...json })).toBeNull();
    expect(check("DELETE", headers)).toBeNull();
  });

  test("requires_a_JSON_body_type", () => {
    expect(
      check("POST", { host: "localhost", "content-type": "text/plain" }),
    ).toBe("UNSUPPORTED_CONTENT_TYPE");
  });
});
