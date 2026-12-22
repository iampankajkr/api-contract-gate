import { randomUUID } from "node:crypto";

import type {
  JsonSchema,
  JsonValue,
  Run,
  RunInput,
  RunSummary,
  ValidationMismatch,
  ValidationStatus,
} from "@/core/contracts/types";
import type { HttpMethod } from "@/core/http/api-request";
import { maskSecrets } from "@/core/http/secrets";
import { getDatabase, type AppDatabase } from "@/server/db";

/** Runs listed for a check. Older ones stay reachable by their address. */
export const HISTORY_LIMIT = 20;

interface RunRow {
  id: string;
  checkId: string;
  checkName: string;
  revisionId: string;
  currentRevisionId: string;
  version: number;
  expectedJson: string;
  schemaJson: string;
  schemaHash: string;
  method: HttpMethod;
  targetUrl: string | null;
  status: ValidationStatus;
  httpStatus: number | null;
  durationMs: number;
  mismatchesJson: string;
  mismatchCount: number | null;
  detail: string | null;
  headerNamesJson: string | null;
  responseText: string | null;
  createdAt: string;
}

export function saveRun(
  input: RunInput,
  database: AppDatabase = getDatabase(),
): Run {
  const save = database.transaction(() => {
    const revision = database
      .prepare(
        "SELECT schema_hash AS schemaHash FROM contract_revisions WHERE id = ? AND contract_id = ?",
      )
      .get(input.revisionId, input.checkId) as
      | { schemaHash: string }
      | undefined;
    if (!revision) {
      throw new Error("The run does not belong to a version of this check");
    }

    const id = randomUUID();
    database
      .prepare(
        `INSERT INTO validation_runs (
          id, contract_id, revision_id, schema_hash, method, target_url, status,
          http_status, duration_ms, mismatches_json, mismatch_count, detail,
          header_names_json, response_text, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.checkId,
        input.revisionId,
        revision.schemaHash,
        input.method,
        // The column was created for runs that always called an API.
        input.targetUrl ?? "",
        input.status,
        input.httpStatus ?? null,
        input.durationMs,
        JSON.stringify(input.mismatches ?? []),
        input.mismatchCount ?? input.mismatches?.length ?? 0,
        input.detail ?? null,
        JSON.stringify(input.headerNames ?? []),
        input.responseText ? maskSecrets(input.responseText) : null,
        new Date().toISOString(),
      );

    // Responses are the only large part of a run, so older ones are dropped.
    database
      .prepare(
        `UPDATE validation_runs SET response_text = NULL
         WHERE contract_id = ? AND response_text IS NOT NULL AND rowid NOT IN (
           SELECT rowid FROM validation_runs WHERE contract_id = ?
           ORDER BY created_at DESC, rowid DESC LIMIT ?
         )`,
      )
      .run(input.checkId, input.checkId, HISTORY_LIMIT);

    return getRun(id, database);
  });

  const run = save.immediate();
  if (!run) throw new Error("The run could not be read back");
  return run;
}

export function getRun(
  id: string,
  database: AppDatabase = getDatabase(),
): Run | null {
  const row = database
    .prepare(
      `SELECT
        runs.id,
        runs.contract_id AS checkId,
        contracts.name AS checkName,
        runs.revision_id AS revisionId,
        contracts.current_revision_id AS currentRevisionId,
        revisions.revision AS version,
        revisions.expected_json AS expectedJson,
        revisions.schema_json AS schemaJson,
        runs.schema_hash AS schemaHash,
        COALESCE(runs.method, 'GET') AS method,
        NULLIF(runs.target_url, '') AS targetUrl,
        runs.status,
        runs.http_status AS httpStatus,
        runs.duration_ms AS durationMs,
        runs.mismatches_json AS mismatchesJson,
        runs.mismatch_count AS mismatchCount,
        runs.detail,
        runs.header_names_json AS headerNamesJson,
        runs.response_text AS responseText,
        runs.created_at AS createdAt
      FROM validation_runs AS runs
      JOIN contracts ON contracts.id = runs.contract_id
      JOIN contract_revisions AS revisions ON revisions.id = runs.revision_id
      WHERE runs.id = ?`,
    )
    .get(id) as RunRow | undefined;
  if (!row) return null;

  const mismatches = JSON.parse(row.mismatchesJson) as ValidationMismatch[];
  return {
    id: row.id,
    checkId: row.checkId,
    checkName: row.checkName,
    version: row.version,
    isCurrent: row.revisionId === row.currentRevisionId,
    expected: JSON.parse(row.expectedJson) as JsonValue,
    schema: JSON.parse(row.schemaJson) as JsonSchema,
    schemaHash: row.schemaHash,
    method: row.method,
    targetUrl: row.targetUrl,
    status: row.status,
    httpStatus: row.httpStatus,
    durationMs: row.durationMs,
    mismatches,
    mismatchCount: row.mismatchCount ?? mismatches.length,
    detail: row.detail,
    headerNames: row.headerNamesJson
      ? (JSON.parse(row.headerNamesJson) as string[])
      : [],
    responseText: row.responseText,
    createdAt: row.createdAt,
  };
}

export function listRuns(
  checkId: string,
  limit = HISTORY_LIMIT,
  database: AppDatabase = getDatabase(),
): RunSummary[] {
  return database
    .prepare(
      `SELECT
        runs.id,
        COALESCE(runs.method, 'GET') AS method,
        NULLIF(runs.target_url, '') AS targetUrl,
        runs.status,
        runs.http_status AS httpStatus,
        COALESCE(runs.mismatch_count, json_array_length(runs.mismatches_json))
          AS mismatchCount,
        revisions.revision AS version,
        runs.created_at AS createdAt
      FROM validation_runs AS runs
      JOIN contract_revisions AS revisions ON revisions.id = runs.revision_id
      WHERE runs.contract_id = ?
      ORDER BY runs.created_at DESC, runs.rowid DESC
      LIMIT ?`,
    )
    .all(checkId, limit) as RunSummary[];
}
