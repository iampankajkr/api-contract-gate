import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { hashSchema } from "@/core/contracts/hash-schema";
import { inferSchema } from "@/core/contracts/infer-schema";
import { EMPTY_REQUEST } from "@/core/http/api-request";
import type { CheckInput, JsonValue, RunInput } from "@/core/contracts/types";
import { openDatabase } from "@/server/db";
import {
  createCheck,
  deleteCheck,
  getCheck,
  listChecks,
  updateCheck,
} from "@/server/repositories/checks";
import {
  getRun,
  HISTORY_LIMIT,
  listRuns,
  saveRun,
} from "@/server/repositories/runs";

function input(expected: JsonValue, name = "Order"): CheckInput {
  return {
    name,
    request: { ...EMPTY_REQUEST, url: "http://localhost/orders/1" },
    expected,
    schema: inferSchema(expected),
  };
}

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

  function save(checkId: string, overrides: Partial<RunInput> = {}) {
    return saveRun(
      {
        checkId,
        revisionId: getCheck(checkId, database)!.current.id,
        method: "GET",
        targetUrl: "http://localhost/orders/1",
        status: "passed",
        httpStatus: 200,
        durationMs: 12,
        ...overrides,
      },
      database,
    );
  }

  test("opening_a_database_twice_keeps_its_data", () => {
    const { id } = createCheck(input({ id: 1 }), database);
    const second = openDatabase(databasePath);

    expect(getCheck(id, second)?.name).toBe("Order");
    second.close();
  });

  test("creates_a_check_with_a_hashed_first_version", () => {
    const expected = { orderId: "ORD-123", total: 49.5 };
    const created = createCheck(input(expected), database);

    expect(created).toMatchObject({
      name: "Order",
      request: { method: "GET", url: "http://localhost/orders/1" },
      current: {
        version: 1,
        expected,
        schemaHash: hashSchema(inferSchema(expected)),
      },
    });
    expect(getCheck(created.id, database)).toEqual(created);
    expect(getCheck("missing", database)).toBeNull();
  });

  test("keeps_the_old_version_when_the_expected_response_changes", () => {
    const first = createCheck(input({ id: 1 }), database);
    const run = save(first.id);
    const second = updateCheck(first.id, input({ id: 1, total: 2 }), database);

    expect(second.current.version).toBe(2);
    expect(getRun(run.id, database)).toMatchObject({
      checkName: "Order",
      version: 1,
      isCurrent: false,
      expected: { id: 1 },
      schemaHash: first.current.schemaHash,
    });
    expect(getRun("missing", database)).toBeNull();
  });

  test("refuses_a_run_for_a_version_of_another_check", () => {
    const first = createCheck(input({ id: 1 }), database);
    const second = createCheck(input({ id: 1 }), database);

    expect(() => save(first.id, { revisionId: second.current.id })).toThrow();
  });

  test("lists_the_latest_result_for_the_current_version_only", () => {
    const { id } = createCheck(input({ id: 1 }), database);
    const lastRun = () => listChecks(database)[0].lastRun;

    expect(lastRun()).toBeNull();
    save(id, { status: "contract_failed", mismatchCount: 4 });
    expect(lastRun()).toMatchObject({ status: "contract_failed", mismatchCount: 4 });
    save(id);
    expect(lastRun()?.status).toBe("passed");
    expect(listRuns(id, 1, database).map(({ status }) => status)).toEqual([
      "passed",
    ]);

    updateCheck(id, input({ id: "1" }), database);
    expect(lastRun()).toBeNull();
  });

  test("keeps_responses_only_for_the_runs_in_the_history", () => {
    const { id } = createCheck(input({ id: 1 }), database);
    const oldest = save(id, { responseText: '{"id":1}' });
    const other = createCheck(input({ id: 1 }), database);
    const untouched = save(other.id, { responseText: '{"id":1}' });
    const newer = Array.from({ length: HISTORY_LIMIT }, () =>
      save(id, { responseText: '{"id":1}' }),
    );

    expect(getRun(oldest.id, database)?.responseText).toBeNull();
    expect(getRun(newer[0].id, database)?.responseText).toBe('{"id":1}');
    expect(getRun(untouched.id, database)?.responseText).toBe('{"id":1}');
  });

  test("deletes_a_check_with_its_versions_and_runs", () => {
    const { id } = createCheck(input({ id: 1 }), database);
    const run = save(id);

    expect(deleteCheck(id, database)).toBe(true);
    expect(getCheck(id, database)).toBeNull();
    expect(getRun(run.id, database)).toBeNull();
    expect(
      database.prepare("SELECT COUNT(*) AS n FROM contract_revisions").get(),
    ).toEqual({ n: 0 });
    expect(deleteCheck(id, database)).toBe(false);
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
      INSERT INTO contracts VALUES ('c', 'Old', NULL, 'r', '2026-01-01', '2026-01-01'),
        ('d', 'Never run', NULL, 's', '2026-01-01', '2026-01-01');
      INSERT INTO contract_revisions VALUES
        ('r', 'c', 1, '{}', '{"type":"object"}', 'h', '2026-01-01'),
        ('s', 'd', 1, '{}', '{"type":"object"}', 'h', '2026-01-01');
      INSERT INTO validation_runs VALUES
        ('u', 'c', 'r', 'h', 'http://localhost/first', 'passed', 200, 5, '[]', '2026-01-01'),
        ('v', 'c', 'r', 'h', 'http://localhost/latest', 'contract_failed', 200, 5,
          '[{"path":"/id","keyword":"required","message":"m","expected":"e","actual":"a"}]',
          '2026-01-02');
    `);
    old.close();

    // The second time covers a database that was upgraded before.
    for (let opened = 0; opened < 2; opened += 1) {
      const upgraded = openDatabase(path);
      try {
        expect(getCheck("c", upgraded)?.request).toEqual({
          ...EMPTY_REQUEST,
          url: "http://localhost/latest",
        });
        expect(getCheck("d", upgraded)?.request.url).toBe("");
        expect(listChecks(upgraded).map(({ method }) => method)).toEqual([
          "GET",
          "GET",
        ]);
        expect(getRun("v", upgraded)).toMatchObject({
          method: "GET",
          mismatchCount: 1,
          detail: null,
          headerNames: [],
          responseText: null,
        });
        expect(listRuns("c", 20, upgraded)[0].mismatchCount).toBe(1);
      } finally {
        upgraded.close();
      }
    }
  });
});
