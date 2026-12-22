# API Contract Gate

Check that an API returns the JSON you agreed on.

Paste an example of the response your frontend needs. API Contract Gate turns it into a contract, calls the real endpoint, and lists every field that is missing or has the wrong type. It runs on your own machine, so it can reach `localhost` and private APIs.

![A report that lists three fields that do not match the contract](docs/images/report.png)

## When it helps

- **Backend developers** can check an endpoint before handing it over.
- **Frontend developers** can check whether a broken screen is caused by a changed response.
- **Teams** can point to a saved report that shows which URL was checked, when, and against which version of the contract.

It checks field names and types, not values. It is not a replacement for an API test suite or an OpenAPI toolchain.

## Install and run

You need the latest release of [Node.js](https://nodejs.org) 22 or 24, and [pnpm](https://pnpm.io/installation) 11. Download or clone this repository, then run these commands in its folder:

```bash
pnpm install
pnpm build
pnpm start
```

Open [http://localhost:3000](http://localhost:3000). To use another port, run `pnpm start --port 3100`.

Contracts and reports are saved in `data/api-contract-gate.db`, which is created on first use. Back up or delete that folder to keep or reset your data.

### Docker

```bash
docker compose up --build
```

Data is kept in the `contract-gate-data` volume. To use another port, set `API_CONTRACT_GATE_PORT`.

Inside a container, `localhost` means the container. To check an API running on your machine, use `http://host.docker.internal:8080` in place of `http://localhost:8080`. On Linux, that API must also listen on an address other than `127.0.0.1`.

## Use it

1. Choose **Try the order example**, or **New contract** to paste your own JSON.
2. Choose **Review fields**. One example cannot show which fields are optional, so set **Required**, **Can be null** and the type where the guess is wrong.
3. Save the contract, enter the URL of an endpoint and choose **Run check**. Add an `Authorization` or other header under **Request headers** if the API needs one.
4. Fix what the report lists and check again.

The order example comes with a built-in sample API that has a broken and a corrected version, so you can see both results without an API of your own.

![The rules of a contract, with a type and two checkboxes for each field](docs/images/rules.png)

When the agreement changes, choose **Change contract**. This saves a new revision, and earlier reports are marked as out of date.

![A contract page with its reports](docs/images/contract.png)

### What each result means

| Result | Meaning |
| --- | --- |
| Passed | Every required field is present with the right type |
| Does not match | The API returned JSON that breaks the contract |
| HTTP error | The status was not 2xx. Redirects are reported and not followed |
| No response | Connection, DNS or certificate problem, or no full answer in 10 seconds |
| Not JSON | The body was empty or could not be read as JSON |
| Too large | The body was larger than 2 MB |

### How a contract is worked out

- Every field in the example is required until you change it. Extra fields in a response are accepted.
- All items of a list are combined. A field missing from some items becomes optional.
- `50` is read as an integer and `49.5` as a number. JSON has no way to tell that `50` is a price, so choose `number` when decimals are possible.
- An empty list accepts any items.

The result is standard [JSON Schema](https://json-schema.org) (draft 2020-12), which you can copy from the contract page.

## Use it from a script

While the app is running, the same check is available over HTTP. This command fails when the endpoint does not pass:

```bash
curl -sS http://localhost:3000/api/contracts/CONTRACT_ID/validate \
  -H 'content-type: application/json' \
  -d '{"targetUrl":"http://localhost:8080/orders/1001","headers":{"Authorization":"Bearer TOKEN"}}' \
  | jq -e '.status == "passed"'
```

| Request | Purpose |
| --- | --- |
| `GET /api/contracts` | List contracts |
| `POST /api/contracts` | Create one from `name`, `expectedJsonText` and optional `ticketReference` and `schema` |
| `GET` or `DELETE /api/contracts/{id}` | Read or delete one |
| `POST /api/contracts/{id}/revisions` | Save a new revision from `expectedJsonText` and optional `schema` |
| `POST /api/contracts/{id}/validate` | Check `targetUrl` with optional `headers` |
| `GET /api/runs/{id}` | Read a report |

## Security

**Do not put this app on the public internet.** It has no login, and calling any URL it is given is its purpose. Anyone who can open it can read your contracts and use your machine to reach other hosts, including private ones.

What the app does to stay safe on your machine:

- It listens on `127.0.0.1` only, and Docker publishes the port on `127.0.0.1` only.
- It refuses requests for unknown host names and writes from other websites, so a page in your browser cannot use it behind your back.
- It never saves header values. Reports list header names only. URLs that contain a username or password are refused.
- It limits the time and size of a response, and refuses schema keywords it does not use.

URLs are saved as you enter them, including the query string. If an API takes its key in the URL, that key is stored in the local database and shown in the report.

To share the app inside a trusted network, put it behind a proxy that adds a login, and list its host name in `API_CONTRACT_GATE_ALLOWED_HOSTS`. All settings are in [`.env.example`](.env.example).

For an API with a private certificate authority, start the app with `NODE_EXTRA_CA_CERTS=/path/to/ca.pem`.

To report a vulnerability, use **Report a vulnerability** on the Security tab of the repository instead of a public issue.

## Limits

- Checks are `GET` requests. Other methods are not supported yet.
- Values, formats and allowed value lists are not checked.
- Each contract covers one response shape.

## Develop

```bash
pnpm dev           # development server on port 3000
pnpm lint
pnpm typecheck
pnpm test          # unit and integration tests
pnpm test:e2e      # production build and browser tests on port 3100
```

The browser tests use Google Chrome on macOS when it is installed. Otherwise run `pnpm exec playwright install chromium` once.

[docs/architecture.md](docs/architecture.md) explains how the code is organised. Please include a test with every fix.

## License

[MIT](LICENSE)
