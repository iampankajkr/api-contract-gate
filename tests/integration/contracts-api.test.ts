import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { hashSchema } from "@/core/contracts/hash-schema";
import { closeDatabase } from "@/server/db";
import {
  DELETE as deleteContractById,
  GET as getContractById,
} from "@/app/api/contracts/[id]/route";
import { POST as createRevision } from "@/app/api/contracts/[id]/revisions/route";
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

  function post(body: unknown) {
    return new Request("http://localhost/api/contracts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  function schemaFor(emailType: string | string[], required: string[]) {
    return {
      type: "object",
      properties: { id: { type: "integer" }, email: { type: emailType } },
      required,
      additionalProperties: true,
    };
  }

  const example = JSON.stringify({ id: 1, email: "a@example.com" });

  test("saves_edited_rules_and_rejects_rules_the_example_breaks", async () => {
    const saved = await createContract(
      post({
        name: "Edited",
        expectedJsonText: example,
        schema: schemaFor(["string", "null"], ["id"]),
      }),
    );
    const conflicting = await createContract(
      post({
        name: "Conflicting",
        expectedJsonText: example,
        schema: schemaFor("boolean", ["id"]),
      }),
    );
    const unsafe = await createContract(
      post({
        name: "Unsafe",
        expectedJsonText: example,
        schema: { type: "string", pattern: "(a+)+$" },
      }),
    );

    expect(saved.status).toBe(201);
    expect((await saved.json()).currentRevision.schema.required).toEqual(["id"]);
    expect(conflicting.status).toBe(400);
    expect((await conflicting.json()).error).toMatchObject({
      code: "EXAMPLE_DOES_NOT_MATCH",
      message: expect.stringContaining("/email"),
    });
    expect(unsafe.status).toBe(400);
    expect((await unsafe.json()).error.code).toBe("INVALID_SCHEMA");
  });

  test("creates_a_revision_and_refuses_one_without_changes", async () => {
    const created = await (await createValidContract("Revised")).json();
    const context = { params: Promise.resolve({ id: created.id as string }) };
    const unchanged = JSON.stringify(created.currentRevision.expected);

    const same = await createRevision(
      post({ expectedJsonText: unchanged }),
      context,
    );
    const changed = await createRevision(
      post({ expectedJsonText: example }),
      context,
    );
    const missing = await createRevision(post({ expectedJsonText: example }), {
      params: Promise.resolve({ id: "missing" }),
    });

    expect(same.status).toBe(409);
    expect(changed.status).toBe(201);
    await expect(changed.json()).resolves.toMatchObject({ revision: 2 });
    expect(missing.status).toBe(404);
  });

  test("deletes_a_contract_once", async () => {
    const created = await (await createValidContract("Deleted")).json();
    const remove = () =>
      deleteContractById(new Request("http://localhost"), {
        params: Promise.resolve({ id: created.id as string }),
      });

    expect((await remove()).status).toBe(204);
    expect((await remove()).status).toBe(404);
  });

  test("refuses_oversized_and_deeply_nested_input_without_failing", async () => {
    const oversized = await createContract(
      post({ name: "Big", expectedJsonText: "x".repeat(2 * 1024 * 1024) }),
    );
    const nested = await createContract(
      post({
        name: "Deep",
        expectedJsonText: "[".repeat(20_000) + "]".repeat(20_000),
      }),
    );

    expect(oversized.status).toBe(413);
    expect(nested.status).toBe(400);
  });
});
