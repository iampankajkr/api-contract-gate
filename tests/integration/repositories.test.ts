import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { hashSchema } from "@/core/contracts/hash-schema";
import { inferSchema } from "@/core/contracts/infer-schema";
import type { JsonValue } from "@/core/contracts/types";
import { openDatabase } from "@/server/db";
import {
  createContract,
  createRevision,
  getContract,
  listContracts,
} from "@/server/repositories/contracts";
import {
  getValidationRun,
  saveValidationRun,
} from "@/server/repositories/runs";

describe("SQLite repositories", () => {
  let directory: string;
  let databasePath: string;
  let database: ReturnType<typeof openDatabase>;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "api-contract-gate-"));
    databasePath = join(directory, "test.db");
    database = openDatabase(databasePath);
  });

  afterEach(() => {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  });

  test("initialization_is_idempotent", () => {
    const secondConnection = openDatabase(databasePath);

    const tables = secondConnection
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      )
      .all() as Array<{ name: string }>;

    expect(tables.map(({ name }) => name)).toEqual(
      expect.arrayContaining(["contracts", "contract_revisions", "validation_runs"]),
    );

    secondConnection.close();
  });

  test("creates_a_contract_with_revision_one", () => {
    const expected: JsonValue = { orderId: "ORD-123", total: 49.5 };
    const schema = inferSchema(expected);

    const created = createContract(
      {
        name: "Order Details API",
        ticketReference: "DEMO-101",
        expected,
        schema,
      },
      database,
    );

    expect(created.name).toBe("Order Details API");
    expect(created.ticketReference).toBe("DEMO-101");
    expect(created.currentRevision).toMatchObject({
      contractId: created.id,
      revision: 1,
      expected,
      schema,
      schemaHash: hashSchema(schema),
    });
  });

  test("new_revisions_are_immutable_and_become_current", () => {
    const firstExpected: JsonValue = { orderId: "ORD-123" };
    const firstSchema = inferSchema(firstExpected);
    const contract = createContract(
      {
        name: "Order Details API",
        expected: firstExpected,
        schema: firstSchema,
      },
      database,
    );

    const secondExpected: JsonValue = { orderId: "ORD-123", total: 49.5 };
    const secondSchema = inferSchema(secondExpected);
    const secondRevision = createRevision(
      contract.id,
      secondExpected,
      secondSchema,
      database,
    );

    expect(secondRevision.revision).toBe(2);
    expect(getContract(contract.id, database)?.currentRevision).toEqual(
      secondRevision,
    );

    const storedFirstRevision = database
      .prepare(
        "SELECT revision, expected_json AS expectedJson FROM contract_revisions WHERE id = ?",
      )
      .get(contract.currentRevision.id) as {
      revision: number;
      expectedJson: string;
    };

    expect(storedFirstRevision.revision).toBe(1);
    expect(JSON.parse(storedFirstRevision.expectedJson)).toEqual(firstExpected);
  });

  test("lists_contracts_and_returns_null_for_missing_ids", () => {
    const expected: JsonValue = { ok: true };
    const created = createContract(
      {
        name: "Health API",
        expected,
        schema: inferSchema(expected),
      },
      database,
    );

    expect(listContracts(database)).toEqual([
      expect.objectContaining({
        id: created.id,
        name: "Health API",
        currentRevisionNumber: 1,
      }),
    ]);
    expect(getContract("missing-contract", database)).toBeNull();
  });

  test("validation_runs_remain_bound_to_the_exact_revision", () => {
    const expected: JsonValue = { orderId: "ORD-123" };
    const contract = createContract(
      {
        name: "Order Details API",
        expected,
        schema: inferSchema(expected),
      },
      database,
    );
    const run = saveValidationRun(
      {
        contractId: contract.id,
        revisionId: contract.currentRevision.id,
        targetUrl: "http://localhost:3000/api/sample/orders/ORD-123",
        status: "passed",
        httpStatus: 200,
        durationMs: 12,
        mismatches: [],
      },
      database,
    );

    const nextExpected: JsonValue = { orderId: "ORD-123", total: 49.5 };
    createRevision(
      contract.id,
      nextExpected,
      inferSchema(nextExpected),
      database,
    );

    expect(getValidationRun(run.id, database)).toMatchObject({
      id: run.id,
      contractId: contract.id,
      contractName: "Order Details API",
      revisionId: contract.currentRevision.id,
      revisionNumber: 1,
      schemaHash: contract.currentRevision.schemaHash,
      isCurrent: false,
      status: "passed",
    });
    expect(getValidationRun("missing-run", database)).toBeNull();
  });
});
