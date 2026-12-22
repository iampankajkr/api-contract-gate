import { randomUUID } from "node:crypto";

import { hashSchema } from "@/core/contracts/hash-schema";
import type {
  ContractRevision,
  ContractSummary,
  ContractWithRevision,
  CreateContractInput,
  JsonSchema,
  JsonValue,
  ValidationStatus,
} from "@/core/contracts/types";
import { getDatabase, type AppDatabase } from "@/server/db";

interface ContractRow {
  id: string;
  name: string;
  ticketReference: string | null;
  createdAt: string;
  updatedAt: string;
  revisionId: string;
  revision: number;
  expectedJson: string;
  schemaJson: string;
  schemaHash: string;
  revisionCreatedAt: string;
}

interface RevisionRow {
  id: string;
  contractId: string;
  revision: number;
  expectedJson: string;
  schemaJson: string;
  schemaHash: string;
  createdAt: string;
}

function mapRevision(row: RevisionRow): ContractRevision {
  return {
    id: row.id,
    contractId: row.contractId,
    revision: row.revision,
    expected: JSON.parse(row.expectedJson) as JsonValue,
    schema: JSON.parse(row.schemaJson) as JsonSchema,
    schemaHash: row.schemaHash,
    createdAt: row.createdAt,
  };
}

function mapContract(row: ContractRow): ContractWithRevision {
  return {
    id: row.id,
    name: row.name,
    ticketReference: row.ticketReference,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    currentRevision: mapRevision({
      id: row.revisionId,
      contractId: row.id,
      revision: row.revision,
      expectedJson: row.expectedJson,
      schemaJson: row.schemaJson,
      schemaHash: row.schemaHash,
      createdAt: row.revisionCreatedAt,
    }),
  };
}

const CONTRACT_SELECT = `
  SELECT
    contracts.id,
    contracts.name,
    contracts.ticket_reference AS ticketReference,
    contracts.created_at AS createdAt,
    contracts.updated_at AS updatedAt,
    revisions.id AS revisionId,
    revisions.revision,
    revisions.expected_json AS expectedJson,
    revisions.schema_json AS schemaJson,
    revisions.schema_hash AS schemaHash,
    revisions.created_at AS revisionCreatedAt
  FROM contracts
  JOIN contract_revisions AS revisions
    ON revisions.id = contracts.current_revision_id
`;

export function createContract(
  input: CreateContractInput,
  database: AppDatabase = getDatabase(),
): ContractWithRevision {
  const create = database.transaction(() => {
    const contractId = randomUUID();
    const revisionId = randomUUID();
    const now = new Date().toISOString();
    const schemaHash = hashSchema(input.schema);

    database
      .prepare(
        `INSERT INTO contracts (
          id, name, ticket_reference, current_revision_id, created_at, updated_at
        ) VALUES (?, ?, ?, NULL, ?, ?)`,
      )
      .run(contractId, input.name, input.ticketReference ?? null, now, now);

    database
      .prepare(
        `INSERT INTO contract_revisions (
          id, contract_id, revision, expected_json, schema_json, schema_hash, created_at
        ) VALUES (?, ?, 1, ?, ?, ?, ?)`,
      )
      .run(
        revisionId,
        contractId,
        JSON.stringify(input.expected),
        JSON.stringify(input.schema),
        schemaHash,
        now,
      );

    database
      .prepare("UPDATE contracts SET current_revision_id = ? WHERE id = ?")
      .run(revisionId, contractId);

    return getContract(contractId, database);
  });

  const contract = create.immediate();
  if (!contract) {
    throw new Error("Contract creation did not produce a readable contract");
  }
  return contract;
}

export function createRevision(
  contractId: string,
  expected: JsonValue,
  schema: JsonSchema,
  database: AppDatabase = getDatabase(),
): ContractRevision {
  const create = database.transaction(() => {
    const current = database
      .prepare(
        `SELECT revisions.revision
         FROM contracts
         JOIN contract_revisions AS revisions
           ON revisions.id = contracts.current_revision_id
         WHERE contracts.id = ?`,
      )
      .get(contractId) as { revision: number } | undefined;

    if (!current) {
      throw new Error(`Contract not found: ${contractId}`);
    }

    const revision: ContractRevision = {
      id: randomUUID(),
      contractId,
      revision: current.revision + 1,
      expected,
      schema,
      schemaHash: hashSchema(schema),
      createdAt: new Date().toISOString(),
    };

    database
      .prepare(
        `INSERT INTO contract_revisions (
          id, contract_id, revision, expected_json, schema_json, schema_hash, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        revision.id,
        revision.contractId,
        revision.revision,
        JSON.stringify(revision.expected),
        JSON.stringify(revision.schema),
        revision.schemaHash,
        revision.createdAt,
      );

    database
      .prepare(
        "UPDATE contracts SET current_revision_id = ?, updated_at = ? WHERE id = ?",
      )
      .run(revision.id, revision.createdAt, contractId);

    return revision;
  });

  return create.immediate();
}

export function getContract(
  id: string,
  database: AppDatabase = getDatabase(),
): ContractWithRevision | null {
  const row = database
    .prepare(`${CONTRACT_SELECT} WHERE contracts.id = ?`)
    .get(id) as ContractRow | undefined;

  return row ? mapContract(row) : null;
}

interface ContractListRow extends ContractRow {
  lastRunStatus: ValidationStatus | null;
  lastRunAt: string | null;
}

export function listContracts(
  database: AppDatabase = getDatabase(),
): ContractSummary[] {
  const rows = database
    .prepare(
      `SELECT listed.*, runs.status AS lastRunStatus, runs.created_at AS lastRunAt
       FROM (${CONTRACT_SELECT}) AS listed
       LEFT JOIN validation_runs AS runs ON runs.rowid = (
         SELECT latest.rowid FROM validation_runs AS latest
         WHERE latest.contract_id = listed.id
           AND latest.revision_id = listed.revisionId
         ORDER BY latest.created_at DESC, latest.rowid DESC
         LIMIT 1
       )
       ORDER BY listed.updatedAt DESC, listed.id ASC`,
    )
    .all() as ContractListRow[];

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    ticketReference: row.ticketReference,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    currentRevisionNumber: row.revision,
    currentSchemaHash: row.schemaHash,
    lastRun:
      row.lastRunStatus && row.lastRunAt
        ? { status: row.lastRunStatus, createdAt: row.lastRunAt }
        : null,
  }));
}

/** Removes a contract with its revisions and reports. Returns false if absent. */
export function deleteContract(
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
