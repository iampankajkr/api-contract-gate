import { randomUUID } from "node:crypto";

import { hashSchema } from "@/core/contracts/hash-schema";
import type {
  Check,
  CheckInput,
  CheckSummary,
  JsonSchema,
  JsonValue,
  ValidationStatus,
} from "@/core/contracts/types";
import {
  EMPTY_REQUEST,
  withoutSecrets,
  type ApiRequest,
  type HttpMethod,
} from "@/core/http/api-request";
import { getDatabase, type AppDatabase } from "@/server/db";

interface CheckRow {
  id: string;
  name: string;
  targetUrl: string | null;
  requestJson: string | null;
  createdAt: string;
  updatedAt: string;
  revisionId: string;
  version: number;
  expectedJson: string;
  schemaJson: string;
  schemaHash: string;
  revisionCreatedAt: string;
}

function mapCheck(row: CheckRow): Check {
  return {
    id: row.id,
    name: row.name,
    request: {
      ...EMPTY_REQUEST,
      ...(row.requestJson ? (JSON.parse(row.requestJson) as ApiRequest) : {}),
      url: row.targetUrl ?? "",
    },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    current: {
      id: row.revisionId,
      version: row.version,
      expected: JSON.parse(row.expectedJson) as JsonValue,
      schema: JSON.parse(row.schemaJson) as JsonSchema,
      schemaHash: row.schemaHash,
      createdAt: row.revisionCreatedAt,
    },
  };
}

export function getCheck(
  id: string,
  database: AppDatabase = getDatabase(),
): Check | null {
  const row = database
    .prepare(
      `SELECT
        contracts.id,
        contracts.name,
        contracts.target_url AS targetUrl,
        contracts.request_json AS requestJson,
        contracts.created_at AS createdAt,
        contracts.updated_at AS updatedAt,
        revisions.id AS revisionId,
        revisions.revision AS version,
        revisions.expected_json AS expectedJson,
        revisions.schema_json AS schemaJson,
        revisions.schema_hash AS schemaHash,
        revisions.created_at AS revisionCreatedAt
      FROM contracts
      JOIN contract_revisions AS revisions
        ON revisions.id = contracts.current_revision_id
      WHERE contracts.id = ?`,
    )
    .get(id) as CheckRow | undefined;

  return row ? mapCheck(row) : null;
}

function requireCheck(id: string, database: AppDatabase): Check {
  const check = getCheck(id, database);
  if (!check) throw new Error(`Check not found: ${id}`);
  return check;
}

/** Saves a version of the expected response and makes it the current one. */
function addRevision(
  checkId: string,
  version: number,
  { expected, schema }: Pick<CheckInput, "expected" | "schema">,
  now: string,
  database: AppDatabase,
): void {
  const revisionId = randomUUID();
  database
    .prepare(
      `INSERT INTO contract_revisions (
        id, contract_id, revision, expected_json, schema_json, schema_hash, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      revisionId,
      checkId,
      version,
      JSON.stringify(expected),
      JSON.stringify(schema),
      hashSchema(schema),
      now,
    );
  database
    .prepare("UPDATE contracts SET current_revision_id = ? WHERE id = ?")
    .run(revisionId, checkId);
}

export function createCheck(
  input: CheckInput,
  database: AppDatabase = getDatabase(),
): Check {
  const create = database.transaction(() => {
    const id = randomUUID();
    const now = new Date().toISOString();
    database
      .prepare(
        `INSERT INTO contracts (id, name, created_at, updated_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(id, input.name, now, now);
    saveRequest(id, input.request, database);
    addRevision(id, 1, input, now, database);
    return requireCheck(id, database);
  });
  return create.immediate();
}

/** Adds a version only when the expected response or its rules changed. */
export function updateCheck(
  id: string,
  input: CheckInput,
  database: AppDatabase = getDatabase(),
): Check {
  const update = database.transaction(() => {
    const { current } = requireCheck(id, database);
    const now = new Date().toISOString();
    database
      .prepare(
        "UPDATE contracts SET name = ?, updated_at = ? WHERE id = ?",
      )
      .run(input.name, now, id);
    saveRequest(id, input.request, database);

    if (
      hashSchema(input.schema) !== current.schemaHash ||
      JSON.stringify(input.expected) !== JSON.stringify(current.expected)
    ) {
      addRevision(id, current.version + 1, input, now, database);
    }
    return requireCheck(id, database);
  });
  return update.immediate();
}

/** Saves the request without its secrets, whatever it was given. */
export function saveRequest(
  id: string,
  request: ApiRequest,
  database: AppDatabase = getDatabase(),
): void {
  const { url, ...rest } = withoutSecrets(request);
  database
    .prepare("UPDATE contracts SET target_url = ?, request_json = ? WHERE id = ?")
    .run(url || null, JSON.stringify(rest), id);
}

interface CheckListRow {
  id: string;
  name: string;
  method: HttpMethod;
  targetUrl: string | null;
  status: ValidationStatus | null;
  mismatchCount: number;
  runAt: string;
}

export function listChecks(
  database: AppDatabase = getDatabase(),
): CheckSummary[] {
  const rows = database
    .prepare(
      `SELECT
        contracts.id,
        contracts.name,
        COALESCE(json_extract(contracts.request_json, '$.method'), 'GET')
          AS method,
        contracts.target_url AS targetUrl,
        runs.status,
        COALESCE(runs.mismatch_count, json_array_length(runs.mismatches_json))
          AS mismatchCount,
        runs.created_at AS runAt
      FROM contracts
      LEFT JOIN validation_runs AS runs ON runs.rowid = (
        SELECT latest.rowid FROM validation_runs AS latest
        WHERE latest.contract_id = contracts.id
          AND latest.revision_id = contracts.current_revision_id
        ORDER BY latest.created_at DESC, latest.rowid DESC
        LIMIT 1
      )
      ORDER BY contracts.created_at DESC, contracts.rowid DESC`,
    )
    .all() as CheckListRow[];

  return rows.map(({ status, mismatchCount, runAt, ...check }) => ({
    ...check,
    lastRun: status ? { status, mismatchCount, createdAt: runAt } : null,
  }));
}

/** Removes a check with its versions and runs. Returns false if absent. */
export function deleteCheck(
  id: string,
  database: AppDatabase = getDatabase(),
): boolean {
  const remove = database.transaction(() => {
    database.prepare("DELETE FROM validation_runs WHERE contract_id = ?").run(id);
    return (
      database.prepare("DELETE FROM contracts WHERE id = ?").run(id).changes > 0
    );
  });
  return remove.immediate();
}
