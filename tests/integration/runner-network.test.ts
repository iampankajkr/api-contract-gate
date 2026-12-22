import { createServer, type Server } from "node:http";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { inferSchema } from "@/core/contracts/infer-schema";
import { runValidation } from "@/core/validation/run-validation";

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

  test("stops_reading_an_endless_response_at_the_limit", async () => {
    const outcome = await runValidation({
      targetUrl: `${baseUrl}/endless`,
      schema,
      maxResponseBytes: 1024 * 1024,
    });

    expect(outcome).toMatchObject({ status: "too_large", httpStatus: 200 });
    expect(outcome.detail).toContain("1 MB");
    expect(bytesOffered).toBeLessThan(20 * 1024 * 1024);
  });

  test("reports_a_redirect_without_following_it", async () => {
    const outcome = await runValidation({
      targetUrl: `${baseUrl}/redirect`,
      schema,
    });

    expect(outcome).toMatchObject({ status: "http_failed", httpStatus: 302 });
    expect(outcome.detail).toContain("redirect to /target");
    expect(redirectTargetCalls).toBe(0);
  });

  test.each([
    ["/empty", "parse_failed", "empty"],
    ["/missing", "http_failed", "Check the path"],
  ])("explains_%s", async (path, status, reason) => {
    const outcome = await runValidation({ targetUrl: baseUrl + path, schema });

    expect(outcome.status).toBe(status);
    expect(outcome.detail).toContain(reason);
  });

  test("times_out_when_the_body_never_finishes", async () => {
    const outcome = await runValidation({
      targetUrl: `${baseUrl}/stalled`,
      schema,
      timeoutMs: 100,
    });

    expect(outcome.status).toBe("network_failed");
    expect(outcome.detail).toContain("within 0.1 seconds");
  });

  test("accepts_JSON_that_starts_with_a_byte_order_mark", async () => {
    const outcome = await runValidation({ targetUrl: `${baseUrl}/bom`, schema });

    expect(outcome.status).toBe("passed");
  });

  test("explains_a_refused_connection_and_a_blocked_port", async () => {
    const refused = await runValidation({
      targetUrl: "http://127.0.0.1:2/",
      schema,
    });
    const blocked = await runValidation({
      targetUrl: "http://127.0.0.1:6000/",
      schema,
    });

    expect(refused.detail).toContain("Nothing is accepting connections");
    expect(blocked.detail).toContain("Port 6000 is blocked");
  });
});
