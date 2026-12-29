# Architecture

API Contract Gate is one Next.js application with a SQLite file. There is no other service. A command line runner makes the same comparison without the application.

```text
browser ──> src/proxy.ts ──> pages and API routes ──> SQLite
                                     │
                                     └──> src/core ──> the API being checked
                                             ▲
terminal or CI ──> src/cli ──────────────────┘
```

| Folder | Responsibility |
| --- | --- |
| `src/core/contracts` | Infer a schema from an example, edit its rules, read untrusted schemas, hash them |
| `src/core/validation` | Call the endpoint once, classify the result, list and describe problems |
| `src/core/http` | Describe a request, read one from cURL, leave out its secrets, read bodies up to a limit |
| `src/core/json` | Format JSON as lines that can be marked, map a problem to its line |
| `src/cli` | Command line runner: options, files, output and exit codes |
| `src/server` | SQLite access, request guard, shared API error handling |
| `src/app` | Pages and HTTP routes |
| `src/components` | Interface parts |
| `src/sample` | Data for the sample check and its built-in API |

`src/core` does not import Next.js, React or the database, so the command line runner uses it as it is. `pnpm build:cli` bundles both into `dist/cli.js`, because Node.js cannot resolve the `@/` imports by itself.

## Checks, versions and runs

A check is a request with the response it should return. It points to its current version, which holds the example, the JSON Schema and a SHA-256 hash of the schema with sorted keys. Versions are never changed: editing the expected response adds one and moves the pointer. A new name or request does not.

The table of fields edits the schema, and the text edits the example, so the two could disagree. The last edit wins. `fitExample` changes the values that no longer fit a type chosen in the table, and `carryRules` keeps choices the text cannot show, such as a field that is optional.

Each run stores the version it was compared with. A result is current while that is still the check's version, and the page of a check shows no other. When the version changes, `compareAgain` compares the last response with the new one. It does not call the API, because a request can change data.

The database and parts of the code use the original names: a check is a row in `contracts`, a version is a row in `contract_revisions`, and a run is a row in `validation_runs`. Renaming the tables would have made upgrades riskier for no gain. New columns are added when the database is opened.

Schemas use a small part of JSON Schema: `type`, `properties`, `required`, `items` and `additionalProperties`. `parseContractSchema` refuses everything else. Keywords such as `pattern` would let a submitted schema stall the validator.

## Secrets

Saved requests never contain secrets, so that the database can be backed up or shared like any other file. `withoutSecrets` replaces them with `<not saved>`, and `saveRequest` applies it to everything it writes. `maskSecrets` does the same for responses, because the answer to a login contains a token. It works on the text of the JSON instead of parsing it, which keeps numbers that JavaScript cannot represent.

The browser keeps the full request in `sessionStorage` and sends it with each run. It is used only while it equals the saved request apart from the secrets, so a change made in another tab wins. `findMissing` refuses a request that still has a placeholder, because sending it would look like a wrong password to the API.

## Running a check

1. `parseTargetUrl` accepts `http:` and `https:` without credentials in the address.
2. One request is sent. `requestHeaders` and `requestBody` build it from the method, login, headers and body. Redirects are not followed, because the result has to describe the address that was entered, and because headers must not reach another host.
3. The body is read as a stream and dropped once it passes 2 MB. The timeout covers the body as well as the headers.
4. Ajv decides whether the response passes and stops at the first problem.
5. If it fails, `collectMismatches` lists the problems. It counts all of them and builds the first 100.

Steps 4 and 5 are separate because Ajv creates an object for every problem when asked for all of them. A 2 MB response can contain millions, which was enough to exhaust the memory of the process. A test compares the collector with Ajv on 1,000 generated cases.

A pasted response starts at step 4 and is saved as a run without an address.

The response is saved with the run when it is at most 256 KB, because the result shows it next to the expected one. Only the last 20 runs of a check keep it.

The address of the built-in sample is the one in the browser. Behind a container or proxy it may not lead back to the app, so `routeRequest` calls the sample on the internal address. This applies only to the sample's own path on the host the request came in on.

## Command line runner

`src/cli/run.ts` reads the options and files, and leaves the call, the comparison and the wording of problems to `src/core`. It stores nothing.

- Exit code 1 is kept for a response with problems. Everything else that goes wrong is 2, so a CI job can tell a broken contract from an API that is down.
- The schema is compiled before the API is called, so a contract that cannot be used is reported without a request.
- Messages never contain values. The reason `JSON.parse` gives for a syntax error quotes the text, so it is left out.

## Request guard

The server has no login, so `src/server/request-guard.ts` runs before every page and route:

- The `Host` header must be a local name or listed in `API_CONTRACT_GATE_ALLOWED_HOSTS`. This stops DNS rebinding.
- Writes with an `Origin` header must come from the app's own origin, and `POST` bodies must be `application/json`. This stops cross-site requests.

Private addresses are allowed as targets on purpose. A public deployment would need the opposite, along with a login and separate storage for each user.
