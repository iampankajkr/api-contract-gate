import { describe, expect, test, vi } from "vitest";

import { inferSchema } from "@/core/contracts/infer-schema";
import { EMPTY_REQUEST } from "@/core/http/api-request";
import { runValidation } from "@/core/validation/run-validation";

const schema = inferSchema({ orderId: "ORD-1001", total: 129.97 });
const request = {
  ...EMPTY_REQUEST,
  url: "https://api.example.test/orders/ORD-1001",
};

describe("runValidation", () => {
  test("classifies_a_valid_response_as_passed", async () => {
    const outcome = await runValidation({
      request,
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
      request,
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
      request,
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
      request,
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
      request,
      schema,
      fetchImpl: vi.fn().mockRejectedValue(new TypeError("connection refused")),
    });

    expect(outcome).toMatchObject({
      status: "network_failed",
      httpStatus: null,
      mismatches: [],
      detail: "The connection failed.",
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
      request,
      schema,
      timeoutMs: 5,
      fetchImpl: fetchImpl as typeof fetch,
    });

    expect(outcome.status).toBe("network_failed");
  });

  test("classifies_body_stream_timeouts_as_network_failed", async () => {
    const fetchImpl = vi.fn(
      (_input: URL | RequestInfo, init?: RequestInit) => {
        const body = new ReadableStream({
          start(controller) {
            init?.signal?.addEventListener("abort", () => {
              controller.error(init.signal?.reason);
            });
          },
        });
        return Promise.resolve(
          new Response(body, {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        );
      },
    );

    const outcome = await runValidation({
      request,
      schema,
      timeoutMs: 5,
      fetchImpl: fetchImpl as typeof fetch,
    });

    expect(outcome.status).toBe("network_failed");
    expect(outcome.httpStatus).toBe(200);
  });

  test("disables_automatic_redirect_following", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: "https://other.example.test/orders/ORD-1001" },
      }),
    );

    const outcome = await runValidation({
      request,
      schema,
      fetchImpl,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ redirect: "manual" }),
    );
    expect(outcome).toMatchObject({ status: "http_failed", httpStatus: 302 });
  });

  test("rejects_non_http_urls_before_fetching", async () => {
    const fetchImpl = vi.fn();

    await expect(
      runValidation({
        request: { ...request, url: "file:///private/secret.json" },
        schema,
        fetchImpl,
      }),
    ).rejects.toThrow("http:// or https://");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test.each([
    ["GET", 404, "may need another method, such as POST"],
    ["POST", 404, "nothing at this address for POST"],
    ["GET", 405, "does not accept GET"],
    ["POST", 422, "Check the body and the headers"],
    ["POST", 401, "under Authorization"],
    ["GET", 500, "failed while it handled"],
  ] as const)("explains_%s_answered_with_%i", async (method, status, reason) => {
    const outcome = await runValidation({
      request: { ...request, method },
      schema,
      fetchImpl: vi.fn().mockResolvedValue(new Response("{}", { status })),
    });

    expect(outcome.detail).toContain(reason);
  });
});
