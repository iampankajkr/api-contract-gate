import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { hashSchema } from "@/core/contracts/hash-schema";
import { closeDatabase } from "@/server/db";
import { GET as getContractById } from "@/app/api/contracts/[id]/route";
import { GET as listContracts, POST as createContract } from "@/app/api/contracts/route";

describe("contract API", () => {
  let directory: string;

  async function createValidContract(name: string, ticketReference?: string) {
    return createContract(
      new Request("http://localhost/api/contracts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          ticketReference,
          expectedJsonText: JSON.stringify({
            orderId: "ORD-1001",
            total: 129.97,
          }),
        }),
      }),
    );
  }

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), "api-contract-gate-api-"));
    process.env.API_CONTRACT_GATE_DB_PATH = join(directory, "api.db");
  });

  afterAll(() => {
    closeDatabase();
    delete process.env.API_CONTRACT_GATE_DB_PATH;
    rmSync(directory, { recursive: true, force: true });
  });

  test("creates_a_contract_with_a_hashed_first_revision", async () => {
    const response = await createValidContract("Order Details API", "DEMO-101");
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body).toMatchObject({
      name: "Order Details API",
      ticketReference: "DEMO-101",
      currentRevision: {
        revision: 1,
        expected: { orderId: "ORD-1001", total: 129.97 },
      },
    });
    expect(body.currentRevision.schemaHash).toBe(
      hashSchema(body.currentRevision.schema),
    );
  });

  test.each(["{", "   "])(
    "rejects_invalid_expected_JSON_without_persisting_it: %j",
    async (expectedJsonText) => {
      const response = await createContract(
        new Request("http://localhost/api/contracts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: "Invalid contract",
            expectedJsonText,
          }),
        }),
      );

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: {
          code: "INVALID_EXPECTED_JSON",
          message: expect.any(String),
        },
      });
    },
  );

  test("lists_created_contracts", async () => {
    await createValidContract("List-owned contract", "LIST-101");
    const response = await listContracts();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.contracts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "List-owned contract",
          ticketReference: "LIST-101",
          currentRevisionNumber: 1,
        }),
      ]),
    );
  });

  test("returns_a_contract_by_id_and_404_for_unknown_ids", async () => {
    const createResponse = await createValidContract("Lookup-owned contract");
    const created = await createResponse.json();
    const id = created.id as string;

    const found = await getContractById(new Request("http://localhost"), {
      params: Promise.resolve({ id }),
    });
    const missing = await getContractById(new Request("http://localhost"), {
      params: Promise.resolve({ id: "missing-contract" }),
    });

    expect(found.status).toBe(200);
    await expect(found.json()).resolves.toMatchObject({ id });
    expect(missing.status).toBe(404);
    await expect(missing.json()).resolves.toEqual({
      error: {
        code: "CONTRACT_NOT_FOUND",
        message: "Contract not found",
      },
    });
  });

  test("rejects_a_null_request_body_as_invalid", async () => {
    const response = await createContract(
      new Request("http://localhost/api/contracts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "null",
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "INVALID_REQUEST",
        message: "Request body must be a JSON object",
      },
    });
  });
});
