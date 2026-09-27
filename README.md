# API Contract Gate

API Contract Gate is a local-first developer tool that turns an expected JSON response into an executable API contract. A backend developer runs the contract against a real endpoint and gets a reproducible, field-level report tied to the exact contract revision and schema hash.

It demonstrates a simple idea: a Jira status should eventually move to **Ready for Frontend** because a trusted check passed—not because somebody uploaded a screenshot.

![API Contract Gate product workflow](./api-contract-gate-workflow.png)

[Explore the interactive product workflow](./api-contract-gate-flow.html) to trace
the implemented local-first path, the failure loop, and the planned CI/Jira gate.

## What the MVP proves

- Infer a JSON Schema Draft 2020-12 contract from expected JSON.
- Store immutable contract revisions in SQLite.
- Bind every validation run to a revision ID and deterministic SHA-256 schema hash.
- Call localhost, staging, or private-network HTTP endpoints from the local runner.
- Distinguish contract, HTTP, network/timeout, and invalid-JSON failures.
- Show normalized mismatch paths such as `/customer/email` and `/items/0/quantity`.
- Keep a stable local report URL that survives page reloads.
- Run the same application with Node.js or Docker.

Jira, authentication, AI generation, CLI/CI runners, and multi-endpoint contracts are intentionally outside this first release.

## Five-minute demo

1. Open the app and select **Create a contract**.
2. Keep the seeded Order Details JSON and select **Preview Contract**.
3. Review the inferred schema, then select **Save Revision 1**.
4. Select **Broken sample** and run validation. The report identifies:
   - missing `/customer/email`
   - incorrect `/total` type
   - incorrect `/items/0/quantity` type
5. Return to the contract, select **Corrected sample**, and run again.
6. The new report passes and remains available at its `/runs/{id}` URL.

## Run locally

Requirements:

- Node.js 22 or newer
- pnpm 11 (declared in `packageManager`)

```bash
corepack enable
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). The default database is `data/api-contract-gate.db` and is created automatically.

To store it elsewhere:

```bash
API_CONTRACT_GATE_DB_PATH=/absolute/path/contracts.db pnpm dev
```

## Run with Docker

```bash
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). Compose stores SQLite in the named `contract-gate-data` volume, so contracts and reports survive container replacement.

If port 3000 is already occupied:

```bash
API_CONTRACT_GATE_PORT=3100 docker compose up --build
```

The browser may use a different host port, but built-in samples are resolved
inside the server on its internal port. For unusual proxy or container setups,
set `API_CONTRACT_GATE_INTERNAL_ORIGIN` to an origin the application server can
use to reach itself.

## Architecture

| Layer | Responsibility |
| --- | --- |
| Next.js App Router | Browser UI and local HTTP routes |
| Contract core | Framework-independent schema inference and canonical hashing |
| Validation core | Ajv validation, error normalization, timeout and response classification |
| SQLite repositories | Immutable revisions, current-revision pointer, stored validation evidence |
| Local runner | Makes one bounded HTTP request to an endpoint reachable from this machine |

The contract and validation modules do not import Next.js or persistence code. That boundary allows a future CLI, CI worker, or Jira adapter to reuse the same behavior.

## Why a local runner?

A hosted service cannot call an API bound to a developer's `localhost`, and many company staging APIs are reachable only inside a private network. Running the validator locally keeps those endpoints reachable without exposing them publicly.

For a future Jira integration, Jira acts as the control plane: it triggers a job and displays its status. A trusted runner inside CI or the company network executes the contract test and returns machine-generated evidence.

## Security boundary

This MVP intentionally accepts arbitrary `http:` and `https:` URLs because it is designed to run on a developer-controlled machine. Do **not** expose it as a public multi-user service without adding authentication, URL allowlists, private-address protections, credential isolation, request-size limits, and a reverse proxy.

Only one request is made per run, with a five-second timeout and no retry. The tool never accepts a user-uploaded pass report as trusted proof.

## Development commands

```bash
pnpm test          # unit and integration tests
pnpm run lint      # ESLint
pnpm run typecheck # strict TypeScript
pnpm run build     # production Next.js build
pnpm run test:e2e  # real browser broken-to-passing journey
```

On macOS, the Playwright configuration uses installed Google Chrome when available. On other systems, install the bundled browser once:

```bash
pnpm exec playwright install chromium
```

The E2E server uses port 3100 to avoid disturbing a normal development server on port 3000.

## Project structure

```text
src/core/contracts/       schema inference, domain types, SHA-256 hashing
src/core/validation/      Ajv validation and HTTP runner
src/server/repositories/  SQLite persistence boundaries
src/app/api/              contract, sample, validation, and report routes
src/app/                  contract workflow and report pages
tests/                    unit, integration, and Playwright coverage
```

## Roadmap

1. Publish the validation core as a CLI for local preflight checks.
2. Add a CI runner that produces signed validation attestations.
3. Build a Jira Forge issue panel and workflow gate.
4. Add team authentication, secrets management, and endpoint allowlists.
5. Support OpenAPI/Postman import and multiple endpoints per contract.

The intended production flow is: approve a versioned contract, implement the API, run the trusted check, and allow the Jira transition only when the latest approved revision passes.
