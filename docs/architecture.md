# Architecture

API Contract Gate is one Next.js application with a SQLite file. There is no other service.

```text
browser ──> src/proxy.ts ──> pages and API routes ──> SQLite
                                     │
                                     └──> src/core ──> the API being checked
```

| Folder | Responsibility |
| --- | --- |
| `src/core/contracts` | Infer a schema from an example, edit its rules, read untrusted schemas, hash them |
| `src/core/validation` | Call the endpoint once, classify the result, list mismatches |
| `src/core/http` | Read bodies up to a limit, check request headers |
| `src/server` | SQLite access, request guard, shared API error handling |
| `src/app` | Pages and HTTP routes |
| `src/components` | Interface parts |
| `src/sample` | Data for the order example and its sample API |

`src/core` does not import Next.js, React or the database, so it could also serve a command-line tool.

## Contracts and revisions

A contract points to its current revision. A revision holds the example, the JSON Schema and a SHA-256 hash of the schema with sorted keys. Revisions are never changed: editing a contract adds one and moves the pointer.

Each report stores the revision and hash it was checked against. A report is current while its revision is the contract's current revision.

Contracts use a small part of JSON Schema: `type`, `properties`, `required`, `items` and `additionalProperties`. `parseContractSchema` refuses everything else. Keywords such as `pattern` would let a submitted schema stall the validator.

## Running a check

1. `parseTargetUrl` accepts `http:` and `https:` without credentials in the URL.
2. One `GET` request is sent. Redirects are not followed, because the report has to describe the URL that was entered, and because headers must not reach another host.
3. The body is read as a stream and dropped once it passes 2 MB. The timeout covers the body as well as the headers.
4. Ajv decides whether the response passes and stops at the first problem.
5. If it fails, `collectMismatches` lists the problems. It counts all of them and builds the first 100.

Steps 4 and 5 are separate because Ajv creates an object for every problem when asked for all of them. A 2 MB response can contain millions, which was enough to exhaust the memory of the process. A test compares the collector with Ajv on 1,000 generated cases.

## Request guard

The server has no login, so `src/server/request-guard.ts` runs before every page and route:

- The `Host` header must be a local name or listed in `API_CONTRACT_GATE_ALLOWED_HOSTS`. This stops DNS rebinding.
- Writes with an `Origin` header must come from the app's own origin, and `POST` bodies must be `application/json`. This stops cross-site requests.

Private addresses are allowed as targets on purpose. A public deployment would need the opposite, along with a login and separate storage for each user.
