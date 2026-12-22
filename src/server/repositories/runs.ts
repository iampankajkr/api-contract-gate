import { randomUUID } from "node:crypto";

import type {
  JsonSchema,
  SaveRunInput,
  ValidationMismatch,
  ValidationRun,
  ValidationRunSummary,
  ValidationRunWithContract,
  ValidationStatus,
} from "@/core/contracts/types";
import { getDatabase, type AppDatabase } from "@/server/db";

interface RunRow {
  id: string;
  contractId: string;
  contractName?: string;
  revisionId: string;
  revisionNumber?: number;
  schemaHash: string;
  targetUrl: string;
  status: ValidationStatus;
  httpStatus: number | null;
  durationMs: number;
  mismatchesJson: string;
  mismatchCount: number | null;
  detail: string | null;
  headerNamesJson: string | null;
  createdAt: string;
  currentRevisionId?: string;
  schemaJson?: string;
}

function mapRun(row: RunRow): ValidationRun {
  const mismatches = JSON.parse(row.mismatchesJson) as ValidationMismatch[];

  return {
    id: row.id,
    contractId: row.contractId,
    revisionId: row.revisionId,
    schemaHash: row.schemaHash,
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
    createdAt: row.createdAt,
  };
}

export function saveValidationRun(
  input: SaveRunInput,
  database: AppDatabase = getDatabase(),
): ValidationRun {
  const revision = database
    .prepare(
      "SELECT schema_hash AS schemaHash FROM contract_revisions WHERE id = ? AND contract_id = ?",
    )
    .get(input.revisionId, input.contractId) as
    | { schemaHash: string }
    | undefined;

  if (!revision) {
    throw new Error("Validation run revision does not belong to the contract");
  }

  const run: ValidationRun = {
    id: randomUUID(),
    contractId: input.contractId,
    revisionId: input.revisionId,
    schemaHash: revision.schemaHash,
    targetUrl: input.targetUrl,
    status: input.status,
    httpStatus: input.httpStatus ?? null,
    durationMs: input.durationMs,
    mismatches: input.mismatches ?? [],
    mismatchCount: input.mismatchCount ?? input.mismatches?.length ?? 0,
    detail: input.detail ?? null,
    headerNames: input.headerNames ?? [],
    createdAt: new Date().toISOString(),
  };

  database
    .prepare(
      `INSERT INTO validation_runs (
        id, contract_id, revision_id, schema_hash, target_url, status,
        http_status, duration_ms, mismatches_json, mismatch_count, detail,
        header_names_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      run.id,
      run.contractId,
      run.revisionId,
      run.schemaHash,
      run.targetUrl,
      run.status,
      run.httpStatus,
      run.durationMs,
      JSON.stringify(run.mismatches),
      run.mismatchCount,
      run.detail,
      JSON.stringify(run.headerNames),
      run.createdAt,
    );

  return run;
}

export function getValidationRun(
  id: string,
  database: AppDatabase = getDatabase(),
): ValidationRunWithContract | null {
  const row = database
    .prepare(
      `SELECT
        runs.id,
        runs.contract_id AS contractId,
        contracts.name AS contractName,
        runs.revision_id AS revisionId,
        revisions.revision AS revisionNumber,
        runs.schema_hash AS schemaHash,
        runs.target_url AS targetUrl,
        runs.status,
        runs.http_status AS httpStatus,
        runs.duration_ms AS durationMs,
        runs.mismatches_json AS mismatchesJson,
        runs.mismatch_count AS mismatchCount,
        runs.detail,
        runs.header_names_json AS headerNamesJson,
        revisions.schema_json AS schemaJson,
        runs.created_at AS createdAt,
        contracts.current_revision_id AS currentRevisionId
      FROM validation_runs AS runs
      JOIN contracts ON contracts.id = runs.contract_id
      JOIN contract_revisions AS revisions ON revisions.id = runs.revision_id
      WHERE runs.id = ?`,
    )
    .get(id) as RunRow | undefined;

  if (
    !row ||
    row.contractName === undefined ||
    row.revisionNumber === undefined ||
    row.schemaJson === undefined
  ) {
    return null;
  }

  return {
    ...mapRun(row),
    contractName: row.contractName,
    revisionNumber: row.revisionNumber,
    isCurrent: row.currentRevisionId === row.revisionId,
    schema: JSON.parse(row.schemaJson) as JsonSchema,
  };
}

export function listValidationRuns(
  contractId: string,
  limit = 20,
  database: AppDatabase = getDatabase(),
): ValidationRunSummary[] {
  return database
    .prepare(
      `SELECT
        runs.id,
        runs.target_url AS targetUrl,
        runs.status,
        COALESCE(runs.mismatch_count, json_array_length(runs.mismatches_json))
          AS mismatchCount,
        revisions.revision AS revisionNumber,
        runs.created_at AS createdAt
      FROM validation_runs AS runs
      JOIN contract_revisions AS revisions ON revisions.id = runs.revision_id
      WHERE runs.contract_id = ?
      ORDER BY runs.created_at DESC, runs.rowid DESC
      LIMIT ?`,
    )
    .all(contractId, limit) as ValidationRunSummary[];
}
