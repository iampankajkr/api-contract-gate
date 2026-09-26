# API Contract Gate MVP Design

## Purpose

API Contract Gate is a local-first web tool for validating a backend API response against the response shape that frontend and product agreed to before implementation. Its purpose is to reduce frontend/backend rework and produce machine-generated evidence that a delivered API matches the latest approved contract.

The first release is a standalone tool. A backend developer can run it on a laptop, open it in a browser, create or import a contract, point it at a localhost or test endpoint, and receive a precise pass/fail report without Jira. Jira, CI, and agent integrations will reuse the same framework-independent validator later.

## Monday Demonstration

The demonstration uses one Order Details contract and one sample ticket reference. The tool includes two implementations of the same sample endpoint:

- A broken response with missing required fields and incorrect types.
- A corrected response that satisfies the approved contract.

The complete demonstration is:

1. Paste expected Order Details JSON.
2. Infer and preview a JSON Schema contract.
3. Save revision 1 as the current approved revision.
4. Run it against the broken response.
5. Show errors using field paths and expected-versus-actual types.
6. Run the same contract against the corrected response.
7. Show a passing report bound to revision 1.
8. Open a stable report URL from the local instance.

## Product Boundaries

### Included

- Local browser UI served by a Next.js application.
- Expected-JSON input and generated JSON Schema preview.
- One contract with immutable revisions.
- All properties observed in the expected JSON are required in the inferred MVP schema.
- HTTP response validation using the latest approved revision.
- Distinct network, HTTP, parsing, and contract-mismatch results.
- Field-level mismatch reporting.
- Persisted contracts, revisions, and validation runs in SQLite.
- A sample Order Details API with broken and corrected modes.
- Docker-ready local distribution.
- Automated unit, integration, and one end-to-end demo-flow test.
- A README explaining local use, architecture, security boundaries, and future adapters.

### Excluded

- Jira authentication, issue panels, comments, attachments, or workflow transitions.
- Authentication, accounts, organizations, or roles.
- AI-generated contracts.
- A packaged desktop application.
- CLI and CI runners.
- Notifications.
- Multiple endpoints per contract or contract collections.
- Production multi-tenant hosting.
- Product naming and branding beyond the working title.

## Architecture

The MVP is a single Next.js and TypeScript repository. The browser UI and server routes live in one deployable application, while contract inference and response validation live in framework-independent modules. Those modules must not import Next.js or database code, allowing future CLI, CI, and Jira adapters to call the same core.

SQLite stores contracts, immutable contract revisions, and validation runs. The local app owns its database file. A future team deployment may replace SQLite with a shared database without changing validator semantics.

The application is Docker-ready. GitHub users can run it locally with a container or normal Node.js commands. A future company deployment may run the web service on an internal server. Localhost APIs will continue to require the local app or a local runner because a shared server cannot reach a developer's localhost.

## Core Components

### Contract Creator

The user enters a contract name, optional ticket reference, and expected JSON. The server rejects invalid JSON, infers a Draft 2020-12-compatible JSON Schema, displays it for confirmation, and saves it as revision 1. Every object property present in the sample is required. Arrays infer their item schema from the first item; empty arrays accept arbitrary item values in the MVP.

### Contract Repository

A contract owns one or more immutable revisions and points to the current approved revision. Saving a new revision never modifies an older revision. Validation runs record the exact revision ID and a deterministic SHA-256 hash of the schema.

### Sample API

The Order Details sample endpoint accepts a mode selecting the broken or corrected payload. Both responses are deterministic so tests and demonstrations remain reproducible.

### Validation Runner

The server receives a contract ID and target HTTP URL, loads the current approved revision, calls the endpoint with a bounded timeout, parses JSON, and validates the body with Ajv. Only `http:` and `https:` targets are accepted. Local and private-network URLs are intentionally supported because this is a local-first developer tool; hosted deployments must add allowlists and network protections before accepting arbitrary targets.

The result is one of:

- `passed`: HTTP request succeeded, JSON parsed, and the body satisfies the schema.
- `contract_failed`: JSON parsed but one or more contract rules failed.
- `http_failed`: the endpoint returned a non-2xx status.
- `network_failed`: connection, DNS, or timeout failure.
- `parse_failed`: the response body was not valid JSON.

### Result Report

The report shows status, target URL, HTTP status when available, contract revision number, schema hash, timestamp, duration, and mismatch details. Each mismatch includes a JSON path, keyword, and readable message. A run is considered current only if its revision matches the contract's current approved revision.

The report URL is stable within the running local instance. It is not publicly shareable unless that instance itself is reachable.

## Data Model

### `contracts`

- `id`
- `name`
- `ticket_reference` nullable
- `current_revision_id` nullable until the first revision is saved
- `created_at`
- `updated_at`

### `contract_revisions`

- `id`
- `contract_id`
- `revision_number`
- `expected_json`
- `json_schema`
- `schema_hash`
- `created_at`

### `validation_runs`

- `id`
- `contract_id`
- `contract_revision_id`
- `target_url`
- `status`
- `http_status` nullable
- `duration_ms`
- `errors_json`
- `created_at`

## Error Handling and Security

- Invalid expected JSON is rejected without losing the user's input.
- Unsupported URL schemes are rejected before any request is attempted.
- Endpoint calls use a bounded timeout and do not retry automatically.
- A non-2xx response is an HTTP failure, not a schema pass or failure.
- Invalid response JSON is reported separately from schema mismatches.
- Validation reports are generated and stored by the service, not uploaded by users as proof.
- The target URL and schema hash are recorded for auditability.
- The README must warn that arbitrary target URLs are safe only in local mode. A hosted version requires authentication, network allowlists, SSRF defenses, and secure secret storage.

## Testing

- Unit tests cover schema inference for nested objects, arrays, nulls, and empty arrays.
- Unit tests cover Ajv error normalization and all validation statuses.
- Repository tests cover immutable revisions, current-revision updates, and run/revision binding.
- Integration tests cover the broken and corrected Order Details payloads.
- One Playwright test covers contract creation, failing validation, passing validation, and opening the report.

## Definition of Done

The release is complete when the full demonstration works locally, the automated test suite passes, the Docker image runs the same flow, and the README enables another developer to reproduce the demo without hidden setup.

## Future Product Direction

The core validator will later support:

- A CLI or CI runner for local/private APIs.
- A shared internal deployment with authentication and a shared database.
- A Jira Forge issue panel that triggers a remote runner and displays trusted results.
- A Jira workflow gate that permits “Ready for Frontend” only when the latest approved contract has a passing machine-generated result.
- Server-generated attestations so screenshots or manually uploaded reports cannot be used as proof.
