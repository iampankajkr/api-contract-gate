import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { PUT as saveCheck } from "@/app/api/checks/[id]/route";
import { POST as runRoute } from "@/app/api/checks/[id]/run/route";
import { GET as getRunRoute } from "@/app/api/runs/[id]/route";
import { POST as openSample } from "@/app/api/sample-check/route";
import { POST as sendOnce } from "@/app/api/send/route";
import { inferSchema } from "@/core/contracts/infer-schema";
import { EMPTY_REQUEST } from "@/core/http/api-request";
import { expectedOrder, SAMPLE_PATH, sampleOrders } from "@/sample/order-payloads";
import { closeDatabase, getDatabase } from "@/server/db";
import {
  createCheck,
  getCheck,
  updateCheck,
} from "@/server/repositories/checks";
import { getRun, listRuns } from "@/server/repositories/runs";

describe("running a check", () => {
  let directory: string;
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    closeDatabase();
    directory = mkdtempSync(join(tmpdir(), "api-contract-gate-run-"));
    process.env.API_CONTRACT_GATE_DB_PATH = join(directory, "run.db");

    server = createServer((request, response) => {
      if (request.url === "/login" && request.method === "POST") {
        let body = "";
        request.on("data", (chunk) => (body += chunk));
        request.on("end", () => {
          const valid = JSON.parse(body).password === "test-value";
          response.writeHead(valid ? 200 : 401);
          response.end(
            valid ? '{"token":"issued-value","user":"asha"}' : '{"error":"no"}',
          );
        });
        return;
      }
      const allowed =
        request.url !== "/private" ||
        request.headers.authorization === "Bearer test-value";
      const known: Record<string, unknown> = {
        "/broken": sampleOrders.broken,
        "/fixed": sampleOrders.fixed,
        "/private": sampleOrders.fixed,
        [`${SAMPLE_PATH}?response=fixed`]: sampleOrders.fixed,
      };
      const body = known[request.url ?? ""];
      response.writeHead(!allowed ? 401 : body ? 200 : 404, {
        "content-type": "application/json",
      });
      response.end(JSON.stringify(allowed && body ? body : { error: "no" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    closeDatabase();
    delete process.env.API_CONTRACT_GATE_DB_PATH;
    rmSync(directory, { recursive: true, force: true });
  });

  function newCheck(url = "") {
    return createCheck({
      name: "Order",
      request: { ...EMPTY_REQUEST, url },
      expected: expectedOrder,
      schema: inferSchema(expectedOrder),
    });
  }

  function send(body: unknown, headers: Record<string, string> = {}) {
    return new Request("http://localhost/", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  }

  function run(id: string, body: unknown = {}, headers = {}) {
    return runRoute(send(body, headers), { params: Promise.resolve({ id }) });
  }

  test("saves_the_problems_and_the_response_of_a_failing_run", async () => {
    const check = newCheck(`${baseUrl}/broken`);
    const response = await run(check.id);
    const body = await response.json();
    const report = await getRunRoute(new Request("http://localhost"), {
      params: Promise.resolve({ id: body.runId }),
    });
    const saved = await report.json();

    expect(response.status).toBe(201);
    expect(body).toMatchObject({
      status: "contract_failed",
      mismatchCount: 3,
      reportUrl: `/runs/${body.runId}`,
    });
    expect(saved).toMatchObject({
      checkId: check.id,
      schemaHash: check.current.schemaHash,
      targetUrl: `${baseUrl}/broken`,
      isCurrent: true,
    });
    expect(
      saved.mismatches.map(({ field }: { field: string }) => field).sort(),
    ).toEqual(["customer.email", "items[0].quantity", "total"]);
    expect(JSON.parse(saved.responseText)).toEqual(sampleOrders.broken);
  });

  test("uses_a_new_address_and_remembers_it", async () => {
    const check = newCheck(`${baseUrl}/broken`);
    const { status } = await (
      await run(check.id, { request: { url: `${baseUrl}/fixed` } })
    ).json();

    expect(status).toBe("passed");
    expect(getCheck(check.id)?.request.url).toBe(`${baseUrl}/fixed`);
  });

  test("refuses_a_bad_or_missing_address_and_an_unknown_check", async () => {
    const check = newCheck();
    const scheme = await run(check.id, {
      request: { url: "file:///etc/hosts" },
    });

    expect(scheme.status).toBe(400);
    expect((await scheme.json()).error).toEqual({
      code: "INVALID_TARGET_URL",
      message: expect.stringContaining("http:// or https://"),
    });
    expect((await run(check.id)).status).toBe(400);
    expect((await run("missing")).status).toBe(404);
  });

  test("sends_headers_but_stores_only_their_names", async () => {
    const check = newCheck(`${baseUrl}/private`);
    const { runId, status } = await (
      await run(check.id, { headers: { Authorization: "Bearer test-value" } })
    ).json();
    const stored = JSON.stringify([
      getDatabase().prepare("SELECT * FROM validation_runs WHERE id = ?").get(runId),
      getDatabase().prepare("SELECT * FROM contracts WHERE id = ?").get(check.id),
    ]);

    expect(status).toBe("passed");
    expect(stored).toContain("Authorization");
    expect(stored).not.toContain("test-value");
  });

  test("never_stores_an_address_that_contains_credentials", async () => {
    const check = newCheck();
    const response = await run(check.id, {
      request: { url: "http://user:hidden@127.0.0.1/x" },
    });

    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).not.toContain("hidden");
    expect(getCheck(check.id)?.request.url).toBe("");
  });

  test("explains_localhost_when_running_in_a_container", async () => {
    const check = newCheck("http://localhost:1/");
    process.env.API_CONTRACT_GATE_CONTAINER = "1";
    try {
      const { runId } = await (await run(check.id)).json();
      expect(getRun(runId)?.detail).toContain("host.docker.internal");
    } finally {
      delete process.env.API_CONTRACT_GATE_CONTAINER;
    }
  });

  test("calls_only_its_own_sample_through_the_internal_address", async () => {
    const own = `http://gate.test:9000${SAMPLE_PATH}?response=fixed`;
    const other = `http://other.test:9000${SAMPLE_PATH}?response=fixed`;
    process.env.API_CONTRACT_GATE_INTERNAL_ORIGIN = baseUrl;
    try {
      const sample = await run(newCheck(own).id, {}, { host: "gate.test:9000" });
      const elsewhere = await run(
        newCheck(other).id,
        {},
        { host: "gate.test:9000" },
      );
      const { runId, status } = await sample.json();

      expect(status).toBe("passed");
      expect(getRun(runId)?.targetUrl).toBe(own);
      expect((await elsewhere.json()).status).toBe("network_failed");
    } finally {
      delete process.env.API_CONTRACT_GATE_INTERNAL_ORIGIN;
    }
  });

  test("marks_a_result_as_outdated_after_the_expected_response_changes", async () => {
    const check = newCheck(`${baseUrl}/fixed`);
    const { runId } = await (await run(check.id)).json();
    const expected = { ...expectedOrder, note: "x" };
    updateCheck(check.id, {
      name: check.name,
      request: check.request,
      expected,
      schema: inferSchema(expected),
    });

    expect(getRun(runId)).toMatchObject({ version: 1, isCurrent: false });
  });

  test("compares_the_last_response_again_when_the_expectation_changes", async () => {
    const check = newCheck(`${baseUrl}/fixed`);
    await run(check.id);
    const save = async (expected: object, url = `${baseUrl}/fixed`) => {
      const response = await saveCheck(
        send({ expectedJsonText: JSON.stringify(expected), request: { url } }),
        { params: Promise.resolve({ id: check.id }) },
      );
      expect(response.status).toBe(200);
      const [latest] = listRuns(check.id, 1);
      return getRun(latest.id)!;
    };

    const changed = await save({ ...expectedOrder, status: true });
    expect(changed).toMatchObject({
      status: "contract_failed",
      isCurrent: true,
      version: 2,
      httpStatus: 200,
      targetUrl: `${baseUrl}/fixed`,
      detail: expect.stringContaining("The API was not called"),
    });
    expect(changed.mismatches.map(({ field }) => field)).toEqual(["status"]);

    // Saving without a change adds nothing.
    expect((await save({ ...expectedOrder, status: true })).id).toBe(changed.id);
    expect(await save(expectedOrder)).toMatchObject({
      status: "passed",
      isCurrent: true,
    });

    // The last response came from another API, so it is not used.
    const moved = await save({ id: 1 }, `${baseUrl}/broken`);
    expect(moved.isCurrent).toBe(false);
  });

  test("does_not_compare_again_when_the_last_call_failed", async () => {
    const check = newCheck(`${baseUrl}/nothing`);
    await run(check.id);
    await saveCheck(
      send({
        expectedJsonText: '{"id":1}',
        request: { url: `${baseUrl}/nothing` },
      }),
      { params: Promise.resolve({ id: check.id }) },
    );

    expect(listRuns(check.id)).toHaveLength(1);
  });

  test("sends_a_request_without_saving_a_run", async () => {
    const count = () =>
      getDatabase().prepare("SELECT COUNT(*) AS n FROM validation_runs").get();
    const before = count();
    const call = async (url: string) =>
      (await sendOnce(send({ request: { url } }))).json();

    await expect(call(`${baseUrl}/fixed`)).resolves.toMatchObject({
      ok: true,
      httpStatus: 200,
      response: sampleOrders.fixed,
    });
    await expect(call(`${baseUrl}/nothing`)).resolves.toMatchObject({
      ok: false,
      httpStatus: 404,
      detail: expect.stringContaining("nothing at this address"),
      responseText: '{"error":"no"}',
    });
    expect((await sendOnce(send({ request: {} }))).status).toBe(400);
    expect(count()).toEqual(before);
  });

  test("checks_a_login_without_storing_the_password_or_the_token", async () => {
    const expected = { token: "x", user: "x" };
    const login = (password: string) => ({
      ...EMPTY_REQUEST,
      method: "POST" as const,
      url: `${baseUrl}/login`,
      body: { type: "json" as const, text: JSON.stringify({ password }) },
    });
    const check = createCheck({
      name: "Login",
      request: login("test-value"),
      expected,
      schema: inferSchema(expected),
    });

    // The saved request has no password, so it cannot be sent by itself.
    const missing = await run(check.id);
    expect(missing.status).toBe(400);
    expect((await missing.json()).error).toMatchObject({
      code: "MISSING_VALUE",
      message: expect.stringContaining("password"),
    });

    const { runId, status } = await (
      await run(check.id, { request: login("test-value") })
    ).json();
    expect(status).toBe("passed");
    expect(getRun(runId)).toMatchObject({
      method: "POST",
      responseText: '{"token":"<not saved>","user":"asha"}',
    });
    const stored = JSON.stringify([
      getDatabase().prepare("SELECT * FROM validation_runs").all(),
      getDatabase().prepare("SELECT * FROM contracts").all(),
    ]);
    expect(stored).not.toContain("test-value");
    expect(stored).not.toContain("issued-value");
  });

  test("compares_a_pasted_response_without_calling_the_API", async () => {
    // Nothing listens at this address, so calling it would fail.
    const check = newCheck("http://127.0.0.1:1/");
    const paste = async (responseText: unknown) => {
      const response = await run(check.id, { responseText });
      return { status: response.status, body: await response.json() };
    };

    const same = await paste(` ${JSON.stringify(expectedOrder)}\n`);
    expect(same).toMatchObject({ status: 201, body: { status: "passed" } });
    const broken = await paste(JSON.stringify(sampleOrders.broken));
    expect(broken.body).toMatchObject({
      status: "contract_failed",
      mismatchCount: 3,
    });
    expect(getRun(broken.body.runId)).toMatchObject({
      targetUrl: null,
      httpStatus: null,
      responseText: JSON.stringify(sampleOrders.broken),
    });
    expect(getCheck(check.id)?.request.url).toBe("http://127.0.0.1:1/");

    for (const text of ["", "{", 5, "[".repeat(50) + "]".repeat(50)]) {
      const refused = await paste(text);
      expect(refused.status).toBe(400);
      expect(refused.body.error.code).toBe("INVALID_RESPONSE");
    }
  });

  test("lets_a_header_for_one_run_replace_the_saved_login", async () => {
    const check = createCheck({
      name: "Private",
      request: {
        ...EMPTY_REQUEST,
        url: `${baseUrl}/private`,
        auth: { type: "bearer", token: "old" },
      },
      expected: expectedOrder,
      schema: inferSchema(expectedOrder),
    });
    const refused = await run(check.id);
    const accepted = await run(check.id, {
      headers: { authorization: "Bearer test-value" },
    });

    expect((await refused.json()).error.code).toBe("MISSING_VALUE");
    expect((await accepted.json()).status).toBe("passed");
    expect(getCheck(check.id)?.request.auth.type).toBe("bearer");
    expect((await run(check.id, { headers: ["x"] })).status).toBe(400);
  });

  test("opens_the_same_sample_check_every_time", async () => {
    const open = async () =>
      (await openSample(send({}, { host: "localhost:3000" }))).json();
    const first = await open();

    expect(first.targetUrl).toBe(
      `http://localhost:3000${SAMPLE_PATH}?response=broken`,
    );
    expect((await open()).id).toBe(first.id);
  });
});
