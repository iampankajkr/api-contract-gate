import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { hashSchema } from "@/core/contracts/hash-schema";
import { inferSchema } from "@/core/contracts/infer-schema";
import type { JsonValue } from "@/core/contracts/types";
import { openDatabase } from "@/server/db";
import {
  createContract,
  createRevision,
  deleteContract,
  getContract,
  listContracts,
} from "@/server/repositories/contracts";
import {
  getValidationRun,
  listValidationRuns,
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

  test("upgrades_a_database_from_the_first_release", () => {
    const path = join(directory, "old.db");
    const old = new Database(path);
    old.exec(`
      CREATE TABLE contracts (id TEXT PRIMARY KEY, name TEXT NOT NULL,
        ticket_reference TEXT, current_revision_id TEXT, created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL);
      CREATE TABLE contract_revisions (id TEXT PRIMARY KEY, contract_id TEXT NOT NULL,
        revision INTEGER NOT NULL, expected_json TEXT NOT NULL, schema_json TEXT NOT NULL,
        schema_hash TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE validation_runs (id TEXT PRIMARY KEY, contract_id TEXT NOT NULL,
        revision_id TEXT NOT NULL, schema_hash TEXT NOT NULL, target_url TEXT NOT NULL,
        status TEXT NOT NULL, http_status INTEGER, duration_ms INTEGER NOT NULL,
        mismatches_json TEXT NOT NULL, created_at TEXT NOT NULL);
      INSERT INTO contracts VALUES ('c', 'Old', NULL, 'r', '2026-01-01', '2026-01-01');
      INSERT INTO contract_revisions VALUES ('r', 'c', 1, '{}', '{"type":"object"}', 'h', '2026-01-01');
      INSERT INTO validation_runs VALUES ('v', 'c', 'r', 'h', 'http://localhost', 'contract_failed',
        200, 5, '[{"path":"/id","keyword":"required","message":"m","expected":"e","actual":"a"}]', '2026-01-01');
    `);
    old.close();

    const upgraded = openDatabase(path);
    try {
      expect(getValidationRun("v", upgraded)).toMatchObject({
        mismatchCount: 1,
        detail: null,
        headerNames: [],
      });
      expect(listValidationRuns("c", 20, upgraded)[0].mismatchCount).toBe(1);
    } finally {
      upgraded.close();
    }
  });

  test("lists_the_latest_result_for_the_current_revision_only", () => {
    const expected: JsonValue = { id: 1 };
    const contract = createContract(
      { name: "Tracked", expected, schema: inferSchema(expected) },
      database,
    );
    const save = (status: "passed" | "contract_failed") =>
      saveValidationRun(
        {
          contractId: contract.id,
          revisionId: contract.currentRevision.id,
          targetUrl: "http://localhost",
          status,
          durationMs: 1,
        },
        database,
      );

    expect(listContracts(database)[0].lastRun).toBeNull();
    save("contract_failed");
    save("passed");
    expect(listContracts(database)[0].lastRun?.status).toBe("passed");
    expect(
      listValidationRuns(contract.id, 1, database).map(({ status }) => status),
    ).toEqual(["passed"]);

    createRevision(contract.id, { id: "1" }, inferSchema({ id: "1" }), database);
    expect(listContracts(database)[0].lastRun).toBeNull();
  });

  test("deletes_a_contract_with_its_revisions_and_reports", () => {
    const expected: JsonValue = { id: 1 };
    const contract = createContract(
      { name: "Removed", expected, schema: inferSchema(expected) },
      database,
    );
    const run = saveValidationRun(
      {
        contractId: contract.id,
        revisionId: contract.currentRevision.id,
        targetUrl: "http://localhost",
        status: "passed",
        durationMs: 1,
      },
      database,
    );

    expect(deleteContract(contract.id, database)).toBe(true);
    expect(getContract(contract.id, database)).toBeNull();
    expect(getValidationRun(run.id, database)).toBeNull();
    expect(deleteContract(contract.id, database)).toBe(false);
  });
});
