import { describe, expect, test, vi } from "vitest";

import { inferSchema } from "@/core/contracts/infer-schema";
import { runValidation } from "@/core/validation/run-validation";

const schema = inferSchema({ orderId: "ORD-1001", total: 129.97 });

describe("runValidation", () => {
  test("classifies_a_valid_response_as_passed", async () => {
    const outcome = await runValidation({
      targetUrl: "https://api.example.test/orders/ORD-1001",
      schema,
      fetchImpl: vi.fn().mockResolvedValue(
        Response.json({ orderId: "ORD-1001", total: 129.97 }),
      ),
    });

    expect(outcome).toMatchObject({
      status: "passed",
      httpStatus: 200,
      mismatches: [],
    });
  });

  test("classifies_schema_mismatches_as_contract_failed", async () => {
    const outcome = await runValidation({
      targetUrl: "https://api.example.test/orders/ORD-1001",
      schema,
      fetchImpl: vi.fn().mockResolvedValue(
        Response.json({ orderId: "ORD-1001", total: "129.97" }),
      ),
    });

    expect(outcome.status).toBe("contract_failed");
    expect(outcome.mismatches).toEqual([
      expect.objectContaining({ path: "/total", keyword: "type" }),
    ]);
  });

  test("classifies_non_success_responses_as_http_failed", async () => {
    const outcome = await runValidation({
      targetUrl: "https://api.example.test/orders/ORD-1001",
      schema,
      fetchImpl: vi.fn().mockResolvedValue(new Response("Unavailable", { status: 503 })),
    });

    expect(outcome).toMatchObject({
      status: "http_failed",
      httpStatus: 503,
      mismatches: [],
    });
  });

  test("classifies_invalid_json_as_parse_failed", async () => {
    const outcome = await runValidation({
      targetUrl: "https://api.example.test/orders/ORD-1001",
      schema,
      fetchImpl: vi.fn().mockResolvedValue(
        new Response("this is not JSON", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    });

    expect(outcome).toMatchObject({
      status: "parse_failed",
      httpStatus: 200,
      mismatches: [],
    });
  });

  test("classifies_fetch_errors_as_network_failed", async () => {
    const outcome = await runValidation({
      targetUrl: "https://api.example.test/orders/ORD-1001",
      schema,
      fetchImpl: vi.fn().mockRejectedValue(new TypeError("connection refused")),
    });

    expect(outcome).toMatchObject({
      status: "network_failed",
      httpStatus: null,
      mismatches: [],
    });
  });

  test("classifies_timeouts_as_network_failed", async () => {
    const fetchImpl = vi.fn(
      (_input: URL | RequestInfo, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );

    const outcome = await runValidation({
      targetUrl: "https://api.example.test/orders/ORD-1001",
      schema,
      timeoutMs: 5,
      fetchImpl: fetchImpl as typeof fetch,
    });

    expect(outcome.status).toBe("network_failed");
  });

  test("rejects_non_http_urls_before_fetching", async () => {
    const fetchImpl = vi.fn();

    await expect(
      runValidation({
        targetUrl: "file:///private/secret.json",
        schema,
        fetchImpl,
      }),
    ).rejects.toThrow("http or https");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
