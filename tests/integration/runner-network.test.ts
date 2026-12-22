// @vitest-environment node
import { createServer, type Server } from "node:http";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { inferSchema } from "@/core/contracts/infer-schema";
import {
  EMPTY_REQUEST,
  type ApiRequest,
  type RequestBody,
} from "@/core/http/api-request";
import { fetchJson, runValidation } from "@/core/validation/run-validation";

/** Uses a real server and the real fetch, unlike the classification tests. */
describe("runValidation over the network", () => {
  let server: Server;
  let baseUrl: string;
  let bytesOffered = 0;
  let redirectTargetCalls = 0;

  beforeAll(async () => {
    server = createServer((request, response) => {
      switch (request.url) {
        case "/endless": {
          const chunk = Buffer.alloc(64 * 1024, "1,");
          response.writeHead(200, { "content-type": "application/json" });
          const send = () => {
            while (!response.destroyed) {
              bytesOffered += chunk.length;
              if (!response.write(chunk)) {
                response.once("drain", send);
                return;
              }
            }
          };
          send();
          return;
        }
        case "/redirect":
          response.writeHead(302, { location: "/target" });
          response.end();
          return;
        case "/target":
          redirectTargetCalls += 1;
          response.end("{}");
          return;
        case "/empty":
          response.writeHead(204);
          response.end();
          return;
        case "/stalled":
          response.writeHead(200, { "content-type": "application/json" });
          response.write("{");
          return;
        case "/echo": {
          let body = "";
          request.on("data", (chunk) => (body += chunk));
          request.on("end", () => {
            const { method, headers } = request;
            response.end(JSON.stringify({ method, headers, body }));
          });
          return;
        }
        case "/bom":
          response.end('\ufeff{"id":1}');
          return;
        default:
          response.statusCode = 404;
          response.end();
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No port");
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const schema = inferSchema({ id: 1 });

  function get(url: string): ApiRequest {
    return { ...EMPTY_REQUEST, url };
  }

  test("stops_reading_an_endless_response_at_the_limit", async () => {
    const outcome = await runValidation({
      request: get(`${baseUrl}/endless`),
      schema,
      maxResponseBytes: 1024 * 1024,
    });

    expect(outcome).toMatchObject({ status: "too_large", httpStatus: 200 });
    expect(outcome.detail).toContain("1 MB");
    expect(bytesOffered).toBeLessThan(20 * 1024 * 1024);
  });

  test("reports_a_redirect_without_following_it", async () => {
    const outcome = await runValidation({
      request: get(`${baseUrl}/redirect`),
      schema,
    });

    expect(outcome).toMatchObject({ status: "http_failed", httpStatus: 302 });
    expect(outcome.detail).toContain("redirect to /target");
    expect(redirectTargetCalls).toBe(0);
  });

  test.each([
    ["/empty", "parse_failed", "empty"],
    ["/missing", "http_failed", "Check the address"],
  ])("explains_%s", async (path, status, reason) => {
    const outcome = await runValidation({ request: get(baseUrl + path), schema });

    expect(outcome.status).toBe(status);
    expect(outcome.detail).toContain(reason);
  });

  async function echo(request: Partial<ApiRequest>) {
    const outcome = await fetchJson({
      request: { ...get(`${baseUrl}/echo`), ...request },
    });
    if (outcome.status !== "received") throw new Error(outcome.status);
    return outcome.body as {
      method: string;
      headers: Record<string, string>;
      body: string;
    };
  }

  const fields = [
    { name: "user", value: "asha rao" },
    { name: "pin", value: "1&2" },
  ];

  test.each([
    [
      { type: "json", text: '{"id": 1}' },
      "application/json",
      '{"id": 1}',
    ],
    [{ type: "text", text: "hello" }, "text/plain", "hello"],
    [
      { type: "form", fields },
      "application/x-www-form-urlencoded",
      "user=asha+rao&pin=1%262",
    ],
    [{ type: "multipart", fields }, "multipart/form-data; boundary=", "asha rao"],
  ] as const)("sends_a_body_of_type_%o", async (body, type, content) => {
    const received = await echo({ method: "POST", body: body as RequestBody });

    expect(received.method).toBe("POST");
    expect(received.headers["content-type"]).toContain(type);
    expect(received.body).toContain(content);
  });

  test("leaves_out_the_body_of_a_GET_request", async () => {
    const received = await echo({ body: { type: "json", text: "{}" } });

    expect(received.body).toBe("");
    expect(received.headers).not.toHaveProperty("content-type");
  });

  test.each([
    [{ type: "bearer", token: "abc" }, "authorization", "Bearer abc"],
    [
      { type: "basic", username: "asha", password: "pä:ss" },
      "authorization",
      `Basic ${Buffer.from("asha:pä:ss").toString("base64")}`,
    ],
    [{ type: "apiKey", name: "X-API-Key", value: "k1" }, "x-api-key", "k1"],
  ] as const)("sends_the_login_%o", async (auth, header, value) => {
    const received = await echo({
      auth,
      headers: [{ name: "X-Client", value: "web" }],
    });

    expect(received.headers).toMatchObject({ [header]: value, "x-client": "web" });
  });

  test("times_out_when_the_body_never_finishes", async () => {
    const outcome = await runValidation({
      request: get(`${baseUrl}/stalled`),
      schema,
      timeoutMs: 100,
    });

    expect(outcome.status).toBe("network_failed");
    expect(outcome.detail).toContain("within 0.1 seconds");
  });

  test("accepts_JSON_that_starts_with_a_byte_order_mark", async () => {
    const outcome = await runValidation({ request: get(`${baseUrl}/bom`), schema });

    expect(outcome.status).toBe("passed");
  });

  test("explains_a_refused_connection_and_a_blocked_port", async () => {
    const refused = await runValidation({
      request: get("http://127.0.0.1:2/"),
      schema,
    });
    const blocked = await runValidation({
      request: get("http://127.0.0.1:6000/"),
      schema,
    });

    expect(refused.detail).toContain("Nothing is accepting connections");
    expect(blocked.detail).toContain("Port 6000 is blocked");
  });
});
