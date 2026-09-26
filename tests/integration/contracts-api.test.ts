import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { hashSchema } from "@/core/contracts/hash-schema";
import { getDatabase } from "@/server/db";
import { GET as getContractById } from "@/app/api/contracts/[id]/route";
import { GET as listContracts, POST as createContract } from "@/app/api/contracts/route";

describe("contract API", () => {
  let directory: string;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), "api-contract-gate-api-"));
    process.env.API_CONTRACT_GATE_DB_PATH = join(directory, "api.db");
  });

  afterAll(() => {
    getDatabase().close();
    delete process.env.API_CONTRACT_GATE_DB_PATH;
    rmSync(directory, { recursive: true, force: true });
  });

  test("creates_a_contract_with_a_hashed_first_revision", async () => {
    const response = await createContract(
      new Request("http://localhost/api/contracts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Order Details API",
          ticketReference: "DEMO-101",
          expectedJsonText: JSON.stringify({
            orderId: "ORD-1001",
            total: 129.97,
          }),
        }),
      }),
    );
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
    const response = await listContracts();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.contracts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Order Details API",
          ticketReference: "DEMO-101",
          currentRevisionNumber: 1,
        }),
      ]),
    );
  });

  test("returns_a_contract_by_id_and_404_for_unknown_ids", async () => {
    const listResponse = await listContracts();
    const listBody = await listResponse.json();
    const id = listBody.contracts[0].id as string;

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
});
