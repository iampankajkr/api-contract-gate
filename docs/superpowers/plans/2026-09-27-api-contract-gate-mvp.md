# API Contract Gate MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Docker-ready local web tool that creates an API response contract from expected JSON, validates broken and corrected sample endpoints, and stores reproducible field-level reports.

**Architecture:** Use one Next.js TypeScript application for the UI and HTTP routes, with framework-independent contract and validation modules. Store immutable contract revisions and validation runs in SQLite; keep future CLI, CI, and Jira adapters outside the MVP while preserving interfaces they can reuse.

**Tech Stack:** Node.js 22+, Next.js App Router, TypeScript, Tailwind CSS, Ajv, better-sqlite3, Vitest, Testing Library, Playwright, Docker.

**Spec:** `docs/superpowers/specs/2026-09-27-api-contract-gate-design.md`

## Global Constraints

- The app must run locally in a browser and validate localhost or private-network HTTP endpoints.
- Contract inference and response validation modules must not import Next.js or storage code.
- All object properties observed in expected JSON are required in the inferred MVP schema.
- Contract revisions are immutable; every run records a revision ID and schema SHA-256 hash.
- Only `http:` and `https:` targets are accepted, with one bounded request and no automatic retry.
- Jira, authentication, AI generation, desktop packaging, CLI/CI runners, and multiple endpoints remain excluded.
- Product copy uses the working title “API Contract Gate”; do not spend implementation time on branding.

## Review Focus

- Invalid or whitespace-only expected JSON must return an actionable error without clearing the input; Task 4 pins this in route and UI tests.
- Empty arrays and `null` values must infer deterministic valid schemas instead of crashing; Task 1 pins both cases.
- Unsupported URL schemes and timed-out endpoints must never be reported as contract failures; Task 3 pins both cases.
- A run against an older revision must remain visible but must not be labeled current; Task 5 pins this behavior.
- SQLite initialization must be idempotent across local and Docker restarts; Task 2 pins repeated initialization.

---

## File Map

- `src/core/contracts/types.ts` — domain types shared by inference, storage, validation, and UI serializers.
- `src/core/contracts/infer-schema.ts` — pure expected-JSON-to-JSON-Schema inference.
- `src/core/contracts/hash-schema.ts` — deterministic schema canonicalization and SHA-256 hashing.
- `src/core/validation/validate-response.ts` — pure Ajv validation and normalized mismatch output.
- `src/core/validation/run-validation.ts` — URL checks, fetch timeout, response classification, and duration.
- `src/server/db.ts` — SQLite connection and idempotent schema initialization.
- `src/server/repositories/contracts.ts` — contract and immutable revision persistence.
- `src/server/repositories/runs.ts` — validation-run persistence and current-result calculation.
- `src/sample/order-payloads.ts` — deterministic expected, broken, and corrected sample payloads.
- `src/app/api/sample/orders/[orderId]/route.ts` — sample endpoint.
- `src/app/api/contracts/route.ts` — contract creation/list route.
- `src/app/api/contracts/[id]/route.ts` — contract details route.
- `src/app/api/contracts/[id]/validate/route.ts` — validation trigger route.
- `src/app/api/runs/[id]/route.ts` — report data route.
- `src/app/page.tsx` — contract list and product introduction.
- `src/app/contracts/new/page.tsx` — expected JSON input, preview, and save flow.
- `src/app/contracts/[id]/page.tsx` — contract details and validation controls.
- `src/app/runs/[id]/page.tsx` — stable validation report.
- `src/components/*` — small presentational components for badges, JSON editors, and mismatch rows.
- `tests/unit/*` — pure module tests.
- `tests/integration/*` — repository and service integration tests.
- `tests/e2e/demo-flow.spec.ts` — complete browser demonstration.
- `Dockerfile`, `docker-compose.yml`, `.dockerignore` — local container distribution.
- `README.md` — setup, demo, architecture, security boundaries, and roadmap.

### Task 1: Scaffold the app and implement contract inference

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `src/app/layout.tsx`, `src/app/globals.css`
- Create: `src/core/contracts/types.ts`
- Create: `src/core/contracts/infer-schema.ts`
- Create: `src/core/contracts/hash-schema.ts`
- Test: `tests/unit/infer-schema.test.ts`
- Test: `tests/unit/hash-schema.test.ts`

**Interfaces:**
- Produces: `inferSchema(value: JsonValue): JsonSchema`
- Produces: `hashSchema(schema: JsonSchema): string`
- Produces domain types `JsonValue`, `JsonSchema`, `ValidationMismatch`, and `ValidationStatus`

- [ ] **Step 1: Scaffold a strict TypeScript Next.js App Router project with Tailwind, Vitest, and the `@/` source alias**

Run: `npm install`
Expected: dependency installation succeeds and a lockfile is created.

- [ ] **Step 2: Write failing inference tests**

Add tests named `infers_nested_required_object_properties`, `infers_array_items_from_first_value`, `infers_empty_array_with_unconstrained_items`, and `infers_null_without_throwing`. Assert the exact schema fragments required by the spec.

- [ ] **Step 3: Run inference tests to verify they fail**

Run: `npm test -- tests/unit/infer-schema.test.ts`
Expected: FAIL because `inferSchema` is not implemented.

- [ ] **Step 4: Implement domain types and `inferSchema(value: JsonValue): JsonSchema`**

Use Draft 2020-12-compatible object, array, string, number, integer, boolean, and null nodes. Every observed object property is required; empty arrays use an empty item schema.

- [ ] **Step 5: Run inference tests to verify they pass**

Run: `npm test -- tests/unit/infer-schema.test.ts`
Expected: PASS.

- [ ] **Step 6: Write failing deterministic-hash tests**

Add tests named `hash_is_stable_across_object_key_order` and `hash_changes_when_schema_changes`.

- [ ] **Step 7: Implement `hashSchema(schema: JsonSchema): string` using recursive key sorting and SHA-256**

- [ ] **Step 8: Run Task 1 tests and static checks**

Run: `npm test -- tests/unit/infer-schema.test.ts tests/unit/hash-schema.test.ts && npm run lint && npm run typecheck`
Expected: all checks pass.

- [ ] **Step 9: Commit**

Run: `git add package.json package-lock.json tsconfig.json next.config.ts postcss.config.mjs src tests && git commit -m "feat: add contract schema inference"`

### Task 2: Add SQLite persistence and immutable revisions

**Files:**
- Create: `src/server/db.ts`
- Create: `src/server/repositories/contracts.ts`
- Create: `src/server/repositories/runs.ts`
- Test: `tests/integration/repositories.test.ts`

**Interfaces:**
- Consumes: `JsonValue`, `JsonSchema`, `ValidationStatus`, and `hashSchema`
- Produces: `createContract(input: CreateContractInput): ContractWithRevision`
- Produces: `createRevision(contractId: string, expected: JsonValue, schema: JsonSchema): ContractRevision`
- Produces: `getContract(id: string): ContractWithCurrentRevision | null`
- Produces: `listContracts(): ContractSummary[]`
- Produces: `saveValidationRun(input: SaveRunInput): ValidationRun`
- Produces: `getValidationRun(id: string): ValidationRunWithContract | null`

- [ ] **Step 1: Write failing repository tests**

Cover contract creation, revision 1 numbering, immutable old revisions, current revision updates, run-to-revision binding, missing IDs, and calling database initialization twice.

- [ ] **Step 2: Run repository tests to verify they fail**

Run: `npm test -- tests/integration/repositories.test.ts`
Expected: FAIL because the database and repositories do not exist.

- [ ] **Step 3: Implement `openDatabase(path?: string): Database` and idempotent table/index creation**

Use `API_CONTRACT_GATE_DB_PATH` when present and a local `data/api-contract-gate.db` default otherwise. Tests pass a temporary path.

- [ ] **Step 4: Implement the contract and run repository interfaces**

Use transactions when creating a contract with its first revision and when changing the current revision pointer. Persist JSON as text and parse it at repository boundaries.

- [ ] **Step 5: Run repository tests**

Run: `npm test -- tests/integration/repositories.test.ts`
Expected: PASS.

- [ ] **Step 6: Run all tests and type checks**

Run: `npm test && npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

Run: `git add src/server tests/integration && git commit -m "feat: persist contracts and validation runs"`

### Task 3: Build the sample API and validation core

**Files:**
- Create: `src/sample/order-payloads.ts`
- Create: `src/core/validation/validate-response.ts`
- Create: `src/core/validation/run-validation.ts`
- Create: `src/app/api/sample/orders/[orderId]/route.ts`
- Test: `tests/unit/validate-response.test.ts`
- Test: `tests/integration/run-validation.test.ts`

**Interfaces:**
- Consumes: `JsonSchema`, `ValidationMismatch`, and `ValidationStatus`
- Produces: `validateResponse(schema: JsonSchema, body: unknown): { valid: boolean; mismatches: ValidationMismatch[] }`
- Produces: `runValidation(input: { targetUrl: string; schema: JsonSchema; timeoutMs?: number; fetchImpl?: typeof fetch }): Promise<RunOutcome>`
- Produces: `expectedOrder`, `brokenOrder`, and `correctedOrder` deterministic fixtures

- [ ] **Step 1: Write failing Ajv normalization tests**

Assert missing `customer.email`, incorrect `/total` type, incorrect `/items/0/quantity` type, and a passing corrected payload. Mismatches must expose JSON path, keyword, and message.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- tests/unit/validate-response.test.ts`
Expected: FAIL because the validator is missing.

- [ ] **Step 3: Implement `validateResponse` with one configured Ajv instance**

Compile schemas and normalize Ajv errors without leaking Ajv-specific objects across the core boundary.

- [ ] **Step 4: Write failing runner classification tests**

Cover `passed`, `contract_failed`, `http_failed`, `parse_failed`, `network_failed`, timeout, and rejection of `file:` URLs before `fetchImpl` is invoked.

- [ ] **Step 5: Implement `runValidation`**

Accept only `http:` and `https:`, use `AbortSignal.timeout`, perform one request, measure duration, and classify the result exactly as the spec defines.

- [ ] **Step 6: Implement deterministic sample payloads and the sample route**

`GET /api/sample/orders/{orderId}?mode=broken|corrected` returns the requested fixture and rejects other modes with status 400.

- [ ] **Step 7: Run Task 3 tests and static checks**

Run: `npm test -- tests/unit/validate-response.test.ts tests/integration/run-validation.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

Run: `git add src/core/validation src/sample src/app/api/sample tests && git commit -m "feat: validate API responses against contracts"`

### Task 4: Create contracts through the API and browser UI

**Files:**
- Create: `src/app/api/contracts/route.ts`
- Create: `src/app/api/contracts/[id]/route.ts`
- Create: `src/app/page.tsx`
- Create: `src/app/contracts/new/page.tsx`
- Create: `src/components/json-input.tsx`
- Create: `src/components/schema-preview.tsx`
- Create: `src/components/status-badge.tsx`
- Test: `tests/integration/contracts-api.test.ts`
- Test: `tests/unit/contract-form.test.tsx`

**Interfaces:**
- Consumes: `inferSchema`, `createContract`, `getContract`, and `listContracts`
- Produces: `POST /api/contracts`, `GET /api/contracts`, and `GET /api/contracts/{id}` JSON contracts used by Task 5

- [ ] **Step 1: Write failing contract API tests**

Cover valid creation, invalid JSON, whitespace-only input, schema hash persistence, ticket-reference persistence, list response, and unknown contract ID.

- [ ] **Step 2: Implement contract API routes**

Return structured `{ error: { code, message } }` responses. Creation accepts `{ name, ticketReference?, expectedJsonText }` and returns the contract plus current revision.

- [ ] **Step 3: Write failing contract-form tests**

Assert the expected JSON remains visible after invalid input, preview renders after valid input, and save navigates to the contract details URL.

- [ ] **Step 4: Implement the contract list and creation pages**

Use a two-step `Preview Contract` then `Save Revision 1` interaction. Seed the editor with the expected Order Details JSON for the demo, while allowing replacement.

- [ ] **Step 5: Run Task 4 tests and static checks**

Run: `npm test -- tests/integration/contracts-api.test.ts tests/unit/contract-form.test.tsx && npm run lint && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

Run: `git add src/app src/components tests && git commit -m "feat: add contract creation workflow"`

### Task 5: Add validation controls and stable reports

**Files:**
- Create: `src/app/api/contracts/[id]/validate/route.ts`
- Create: `src/app/api/runs/[id]/route.ts`
- Create: `src/app/contracts/[id]/page.tsx`
- Create: `src/app/runs/[id]/page.tsx`
- Create: `src/components/validation-runner.tsx`
- Create: `src/components/mismatch-list.tsx`
- Test: `tests/integration/validation-api.test.ts`
- Test: `tests/unit/report-view.test.tsx`

**Interfaces:**
- Consumes: `getContract`, `runValidation`, `saveValidationRun`, and `getValidationRun`
- Produces: `POST /api/contracts/{id}/validate` and `GET /api/runs/{id}`
- Produces report presentation that labels a run current only when `contract_revision_id === current_revision_id`

- [ ] **Step 1: Write failing validation API tests**

Cover broken sample persistence, corrected sample persistence, unsupported scheme, missing contract, target URL recording, revision/hash binding, and one response from an older revision marked non-current.

- [ ] **Step 2: Implement validation and report API routes**

Validation accepts `{ targetUrl }`, always loads the current revision, runs once, persists the outcome, and returns the report ID and URL.

- [ ] **Step 3: Write failing report-view tests**

Assert pass and failure badges, field-level mismatch rows, schema hash and revision display, network/HTTP/parse messages, and the non-current warning.

- [ ] **Step 4: Implement contract details, validation controls, and report page**

Provide one-click buttons that populate the broken and corrected sample URLs, plus an editable target URL. On completion, navigate to the stable report page.

- [ ] **Step 5: Run Task 5 tests and the full suite**

Run: `npm test && npm run lint && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

Run: `git add src/app src/components tests && git commit -m "feat: add validation reports"`

### Task 6: Verify the demo, package it with Docker, and document it

**Files:**
- Create: `playwright.config.ts`
- Create: `tests/e2e/demo-flow.spec.ts`
- Create: `Dockerfile`
- Create: `docker-compose.yml`
- Create: `.dockerignore`
- Create: `.env.example`
- Create: `README.md`
- Modify: `package.json`

**Interfaces:**
- Consumes: every user-visible flow from Tasks 1–5
- Produces: reproducible local Node and Docker setup, final demo test, and contributor documentation

- [ ] **Step 1: Write the failing Playwright demo test**

The test creates the seeded Order Details contract, runs the broken endpoint and asserts three mismatch paths, runs the corrected endpoint and asserts `Passed`, then reloads the report URL and confirms the same result remains.

- [ ] **Step 2: Run the end-to-end test to expose integration gaps**

Run: `npm run test:e2e`
Expected: FAIL until all selectors, navigation, and startup configuration support the flow.

- [ ] **Step 3: Fix only integration issues required by the end-to-end test**

Do not add features outside the spec. Use stable accessible labels and `data-testid` only where role/name selectors are insufficient.

- [ ] **Step 4: Run the end-to-end and complete verification suite**

Run: `npm test && npm run lint && npm run typecheck && npm run build && npm run test:e2e`
Expected: all commands pass.

- [ ] **Step 5: Add Docker packaging and persistent data volume**

The container runs the production Next.js server, stores SQLite at `/app/data/api-contract-gate.db`, exposes port 3000, and runs as a non-root user. Compose mounts a named data volume.

- [ ] **Step 6: Build and smoke-test the container**

Run: `docker compose build && docker compose up -d && curl -f http://localhost:3000/api/contracts && docker compose down`
Expected: build succeeds, health request returns 200, and the container stops cleanly while retaining the named volume.

- [ ] **Step 7: Write the README**

Document the problem, local Node setup, Docker setup, five-minute broken-to-passing demo, architecture boundaries, database location, arbitrary-URL local-mode warning, test commands, and roadmap for CLI/CI and Jira Forge adapters.

- [ ] **Step 8: Final verification from a clean checkout**

Run: `npm ci && npm test && npm run lint && npm run typecheck && npm run build && npm run test:e2e`
Expected: all commands pass without undocumented setup.

- [ ] **Step 9: Commit**

Run: `git add . && git commit -m "docs: package and document the MVP"`
