import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

import Database from "better-sqlite3";

export type AppDatabase = Database.Database;

const DEFAULT_DATABASE_PATH = resolve("data/api-contract-gate.db");

const DATABASE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS contracts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    ticket_reference TEXT,
    current_revision_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS contract_revisions (
    id TEXT PRIMARY KEY,
    contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    expected_json TEXT NOT NULL,
    schema_json TEXT NOT NULL,
    schema_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(contract_id, revision)
  );

  CREATE TABLE IF NOT EXISTS validation_runs (
    id TEXT PRIMARY KEY,
    contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    revision_id TEXT NOT NULL REFERENCES contract_revisions(id),
    schema_hash TEXT NOT NULL,
    target_url TEXT NOT NULL,
    status TEXT NOT NULL,
    http_status INTEGER,
    duration_ms INTEGER NOT NULL,
    mismatches_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_contract_revisions_contract
    ON contract_revisions(contract_id, revision DESC);

  CREATE INDEX IF NOT EXISTS idx_validation_runs_contract
    ON validation_runs(contract_id, created_at DESC);
`;

export function openDatabase(path?: string): AppDatabase {
  const databasePath = path ?? process.env.API_CONTRACT_GATE_DB_PATH ?? DEFAULT_DATABASE_PATH;

  if (databasePath !== ":memory:") {
    mkdirSync(dirname(databasePath), { recursive: true });
  }

  const database = new Database(databasePath);
  database.pragma("foreign_keys = ON");
  database.pragma("journal_mode = WAL");
  database.exec(DATABASE_SCHEMA);

  return database;
}

let defaultDatabase: AppDatabase | undefined;

export function getDatabase(): AppDatabase {
  defaultDatabase ??= openDatabase();
  return defaultDatabase;
}

export function closeDatabase(): void {
  if (defaultDatabase?.open) {
    defaultDatabase.close();
  }
  defaultDatabase = undefined;
}
