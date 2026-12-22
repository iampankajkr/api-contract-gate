import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { POST as validateContract } from "@/app/api/contracts/[id]/validate/route";
import { GET as getRun } from "@/app/api/runs/[id]/route";
import { inferSchema } from "@/core/contracts/infer-schema";
import { closeDatabase, getDatabase } from "@/server/db";
import {
  createContract,
  createRevision,
} from "@/server/repositories/contracts";
import { getValidationRun } from "@/server/repositories/runs";
import { brokenOrder, correctedOrder, expectedOrder } from "@/sample/order-payloads";

describe("validation API", () => {
  let directory: string;
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    closeDatabase();
    directory = mkdtempSync(join(tmpdir(), "api-contract-gate-validation-"));
    process.env.API_CONTRACT_GATE_DB_PATH = join(directory, "validation.db");

    server = createServer((request, response) => {
      response.setHeader("content-type", "application/json");
      if (
        request.url === "/broken" ||
        request.url === "/api/sample/orders/ORD-1001?mode=broken"
      ) {
        response.end(JSON.stringify(brokenOrder));
        return;
      }
      if (
        request.url === "/corrected" ||
        request.url === "/api/sample/orders/ORD-1001?mode=corrected"
      ) {
        response.end(JSON.stringify(correctedOrder));
        return;
      }
      if (request.url === "/private") {
        const allowed = request.headers.authorization === "Bearer test-value";
        response.statusCode = allowed ? 200 : 401;
        response.end(JSON.stringify(allowed ? correctedOrder : {}));
        return;
      }
      response.statusCode = 404;
      response.end(JSON.stringify({ error: "not found" }));
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Test server did not expose a TCP port");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    closeDatabase();
    delete process.env.API_CONTRACT_GATE_DB_PATH;
    rmSync(directory, { recursive: true, force: true });
  });

  function newOrderContract() {
    return createContract({
      name: "Order Details API",
      ticketReference: "DEMO-101",
      expected: expectedOrder,
      schema: inferSchema(expectedOrder),
    });
  }

  async function run(
    contractId: string,
    targetUrl: string,
    sampleMode?: "broken" | "corrected",
  ) {
    return validateContract(
      new Request(`http://localhost/api/contracts/${contractId}/validate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetUrl, sampleMode }),
      }),
      { params: Promise.resolve({ id: contractId }) },
    );
  }

  test("persists_broken_and_corrected_sample_results", async () => {
    const contract = newOrderContract();

    const brokenResponse = await run(contract.id, `${baseUrl}/broken`);
    const brokenBody = await brokenResponse.json();
    const brokenReport = await getRun(new Request("http://localhost"), {
      params: Promise.resolve({ id: brokenBody.runId }),
    });
    const broken = await brokenReport.json();

    expect(brokenResponse.status).toBe(201);
    expect(brokenBody.reportUrl).toBe(`/runs/${brokenBody.runId}`);
    expect(broken).toMatchObject({
      contractId: contract.id,
      revisionId: contract.currentRevision.id,
      schemaHash: contract.currentRevision.schemaHash,
      targetUrl: `${baseUrl}/broken`,
      status: "contract_failed",
      isCurrent: true,
    });
    expect(broken.mismatches.map(({ path }: { path: string }) => path)).toEqual(
      expect.arrayContaining([
        "/customer/email",
        "/total",
        "/items/0/quantity",
      ]),
    );

    const correctedResponse = await run(contract.id, `${baseUrl}/corrected`);
    const correctedBody = await correctedResponse.json();
    const correctedReport = await getRun(new Request("http://localhost"), {
      params: Promise.resolve({ id: correctedBody.runId }),
    });

    await expect(correctedReport.json()).resolves.toMatchObject({
      status: "passed",
      mismatches: [],
      targetUrl: `${baseUrl}/corrected`,
    });
  });

  test("rejects_unsupported_schemes_and_missing_contracts", async () => {
    const contract = newOrderContract();
    const unsupported = await run(contract.id, "file:///private/secret.json");
    const missing = await run("missing-contract", `${baseUrl}/corrected`);

    expect(unsupported.status).toBe(400);
    await expect(unsupported.json()).resolves.toEqual({
      error: {
        code: "INVALID_TARGET_URL",
        message: expect.stringContaining("http:// or https://"),
      },
    });
    expect(missing.status).toBe(404);
  });

  test("sends_headers_but_stores_only_their_names", async () => {
    const contract = newOrderContract();
    const response = await validateContract(
      new Request("http://localhost/", {
        method: "POST",
        body: JSON.stringify({
          targetUrl: `${baseUrl}/private`,
          headers: { Authorization: "Bearer test-value" },
        }),
      }),
      { params: Promise.resolve({ id: contract.id }) },
    );
    const body = await response.json();
    const stored = getDatabase()
      .prepare("SELECT * FROM validation_runs WHERE id = ?")
      .get(body.runId);

    expect(body.status).toBe("passed");
    expect(JSON.stringify(stored)).toContain("Authorization");
    expect(JSON.stringify(stored)).not.toContain("test-value");
  });

  test("never_stores_a_URL_that_contains_credentials", async () => {
    const contract = newOrderContract();
    const response = await run(contract.id, "http://user:hidden@127.0.0.1/x");

    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).not.toContain("hidden");
    expect(
      getDatabase()
        .prepare("SELECT COUNT(*) AS n FROM validation_runs WHERE contract_id = ?")
        .get(contract.id),
    ).toEqual({ n: 0 });
  });

  test("explains_localhost_when_running_in_a_container", async () => {
    const contract = newOrderContract();
    process.env.API_CONTRACT_GATE_CONTAINER = "1";
    try {
      const { runId } = await (
        await run(contract.id, "http://localhost:1/")
      ).json();
      expect(getValidationRun(runId)?.detail).toContain("host.docker.internal");
    } finally {
      delete process.env.API_CONTRACT_GATE_CONTAINER;
    }
  });

  test("resolves_built_in_samples_from_the_server_origin", async () => {
    const contract = newOrderContract();
    process.env.API_CONTRACT_GATE_INTERNAL_ORIGIN = baseUrl;

    try {
      const response = await run(
        contract.id,
        "http://browser-host:3100/api/sample/orders/ORD-1001?mode=corrected",
        "corrected",
      );
      const { runId } = await response.json();
      const reportResponse = await getRun(new Request("http://localhost"), {
        params: Promise.resolve({ id: runId }),
      });

      expect(response.status).toBe(201);
      await expect(reportResponse.json()).resolves.toMatchObject({
        status: "passed",
        targetUrl: `${baseUrl}/api/sample/orders/ORD-1001?mode=corrected`,
      });
    } finally {
      delete process.env.API_CONTRACT_GATE_INTERNAL_ORIGIN;
    }
  });

  test("marks_a_run_non_current_after_a_new_revision_is_created", async () => {
    const contract = newOrderContract();
    const response = await run(contract.id, `${baseUrl}/corrected`);
    const { runId } = await response.json();

    const nextExpected = { ...expectedOrder, deliveryWindow: "09:00–12:00" };
    createRevision(
      contract.id,
      nextExpected,
      inferSchema(nextExpected),
      getDatabase(),
    );

    const reportResponse = await getRun(new Request("http://localhost"), {
      params: Promise.resolve({ id: runId }),
    });

    await expect(reportResponse.json()).resolves.toMatchObject({
      revisionId: contract.currentRevision.id,
      revisionNumber: 1,
      isCurrent: false,
    });
  });
});
