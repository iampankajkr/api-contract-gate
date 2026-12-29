# API Contract Gate

Check that an API returns what you expect.

Screens break when an API leaves out a field or changes its type. Save the response you expect in API Contract Gate, then compare new responses with it. The app calls the API for you or takes a response you paste, and shows every field that is missing or has the wrong type.

It runs on your own machine, so it can reach `localhost` and private APIs.

![A result with three problems, and the expected and received responses side by side](docs/images/result.png)

## When it helps

- **Backend developers** can check an endpoint before handing it over.
- **Frontend developers** can check whether a broken screen is caused by a changed response.
- **Teams** can agree on a response before the API exists, and check it later.

It compares field names and types, not values. It is not a replacement for an API test suite or an OpenAPI toolchain.

## Install and run

You need the latest release of [Node.js](https://nodejs.org) 22 or 24, and [pnpm](https://pnpm.io/installation) 11. Download or clone this repository, then run these commands in its folder:

```bash
pnpm install
pnpm build
pnpm start
```

Open [http://localhost:3000](http://localhost:3000). To use another port, run `pnpm start --port 3100`.

Checks and results are saved in `data/api-contract-gate.db`, which is created on first use. Back up or delete that folder to keep or reset your data.

### Docker

```bash
docker compose up --build
```

Data is kept in the `contract-gate-data` volume. To use another port, set `API_CONTRACT_GATE_PORT`.

Inside a container, `localhost` means the container. To check an API running on your machine, use `http://host.docker.internal:8080` in place of `http://localhost:8080`. On Linux, that API must also listen on an address other than `127.0.0.1`.

## Use it

Choose **Try it with a sample** first. It opens a check of a built-in API and lets you switch between a broken and a fixed response.

Then check your own API:

1. **Get the current response.** Choose **New check**, paste a cURL command or enter the request, and choose **Send**. If you already have a response, or the API does not exist yet, skip this step and paste the JSON.
2. **Edit it until it is what you expect.** Change a type in the table, or edit the JSON to add, rename or remove fields. Each follows the other. Untick **Required** for fields that may be left out, then choose **Save expected response**.
3. **Compare.** Choose **Call the API** or **Paste a response**. The result lists every field that differs from what you saved.

![A new check with a POST request, its response and the list of fields, one of which was changed](docs/images/new-check.png)

### The request

| Part | Choices |
| --- | --- |
| Method | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` |
| Authorization | Bearer token, username and password (Basic), or an API key in a header |
| Headers | Any, except those the HTTP client sets itself |
| Body | JSON, URL encoded form, multipart form without files, or text |

To copy a request as cURL in Chrome, open DevTools, choose **Network**, right-click the request and choose **Copy**, then **Copy as cURL**. API tools such as Postman can show a request as cURL too.

Requests are sent for real each time. A `POST`, `PUT`, `PATCH` or `DELETE` can change data, so use a test environment for those.

Passwords, tokens and keys are not saved. They stay in the browser tab until you close it, and the app asks for them again after that. See [Security](#security) for the details.

When the API is right and your expectation is not, choose **Edit**. After you save, the last response is compared again with what you now expect, without calling the API. Earlier results stay in **History** with the version they were compared with.

### What each result means

| Result | Meaning |
| --- | --- |
| Matches | Every required field is there and has the right type |
| Problems | The API returned JSON with missing fields or wrong types |
| API error | The status was not 2xx. Redirects are reported and not followed |
| No answer | Connection, DNS or certificate problem, or no full answer in 10 seconds |
| Not JSON | The response was empty or could not be read as JSON |
| Too large | The response was larger than 2 MB |

### How the fields are worked out

- Every field in the example is required until you change it. Extra fields in a response are accepted.
- All items of a list are combined. A field missing from some items becomes optional.
- `50` is read as an integer and `49.5` as a number. JSON has no way to tell that `50` is a price, so choose `number` when decimals are possible.
- An empty list accepts any items.

The rules are standard [JSON Schema](https://json-schema.org) (draft 2020-12). You can copy them from the **Expected response** tab.

## Use it from the command line

The command line runner makes the same comparison without the app or a saved check, so it also fits a CI job. It needs one file with the response you expect. Build the runner once:

```bash
pnpm install
pnpm build:cli
```

Then give it the file, and either an address to call or a response you saved:

```bash
node dist/cli.js order.json --url http://localhost:8080/orders/1001 \
  --header "Authorization: Bearer $API_TOKEN"

node dist/cli.js order.json --response response.json
```

```text
2 problems in the response
  customer.email is missing. Expected a string.
  items[].quantity is a string in 3 places. Expected an integer.
```

The file is an example of the response, or a JSON Schema if it has `$schema` at the top. Every field of an example is required. For optional fields, copy the rules from the **Expected response** tab of a check into a file.

| Exit code | Meaning |
| --- | --- |
| `0` | The response matches |
| `1` | The response has problems |
| `2` | The call failed, or the input cannot be used |

The call is a `GET` request with the same limits as in the app: 10 seconds, 2 MB and no redirects. Header values, response values and the query of an address are never printed. Field names are.

Run the file with `node` as shown. A `pnpm` script would print the whole command, including the token.

### GitHub Actions

This workflow checks an API on every pull request. It expects the file at `contracts/order.json` in your repository, a variable named `API_URL` and a secret named `API_TOKEN`:

```yaml
name: API contract

on: pull_request

permissions:
  contents: read

jobs:
  contract:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/checkout@v7
        with:
          repository: iampankajkr/api-contract-gate
          path: api-contract-gate
      - uses: pnpm/action-setup@v6
        with:
          package_json_file: api-contract-gate/package.json
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - name: Build the runner
        working-directory: api-contract-gate
        run: |
          pnpm install --frozen-lockfile
          pnpm build:cli
      - name: Compare the response
        env:
          API_URL: ${{ vars.API_URL }}
          API_TOKEN: ${{ secrets.API_TOKEN }}
        run: |
          node api-contract-gate/dist/cli.js contracts/order.json \
            --url "$API_URL/orders/1001" \
            --header "Authorization: Bearer $API_TOKEN"
```

Add `ref` with a commit SHA to the second checkout to stay on one version. GitHub does not give secrets to pull requests from forks.

## Use the HTTP API

While the app is running, a saved check can be run over HTTP. Its ID is the last part of its page address. This command fails when the response does not match:

```bash
curl -sS http://localhost:3000/api/checks/CHECK_ID/run \
  -H 'content-type: application/json' \
  -d '{"headers":{"Authorization":"Bearer TOKEN"}}' \
  | jq -e '.status == "passed"'
```

To compare a response you already have, send it as text in `responseText`. The API is not called.

`headers` are used for this run only. If the body of the request holds a password, send the whole `request` instead, because the saved one has no secrets:

```json
{
  "request": {
    "method": "POST",
    "url": "http://localhost:8080/login",
    "headers": [{ "name": "X-Client", "value": "ci" }],
    "auth": { "type": "none" },
    "body": { "type": "json", "text": "{\"email\":\"asha@example.com\",\"password\":\"…\"}" }
  }
}
```

`auth` is one of `{"type":"bearer","token"}`, `{"type":"basic","username","password"}` or `{"type":"apiKey","name","value"}`. `body` holds `text` for the types `json` and `text`, and `fields` for `form` and `multipart`. Parts you leave out are empty.

| Request | Purpose |
| --- | --- |
| `GET /api/checks` | List checks with their last result |
| `POST /api/checks` | Create one from `expectedJsonText` and optional `name`, `request` and `schema` |
| `GET`, `PUT` or `DELETE /api/checks/{id}` | Read, replace or delete one |
| `POST /api/checks/{id}/run` | Call the API and compare, with optional `headers` and `request`. A changed request is saved without its secrets. Or compare `responseText` |
| `POST /api/send` | Send a `request` once and return the answer. Nothing is saved |
| `GET /api/runs/{id}` | Read a result |

## Security

**Do not put this app on the public internet.** It has no login, and calling any address it is given is its purpose. Anyone who can open it can read your checks and use your machine to reach other hosts, including private ones.

What the app does to stay safe on your machine:

- It listens on `127.0.0.1` only, and Docker publishes the port on `127.0.0.1` only.
- It refuses requests for unknown host names and writes from other websites, so a page in your browser cannot use it behind your back.
- It does not save secrets. This covers everything under **Authorization**, headers such as `Cookie` or `X-API-Key`, and body fields with names such as `password`, `token`, `api_key` or `otp`. Fields with such names are also replaced with `<not saved>` in saved responses. Results list header names only. Addresses that contain a username or password are refused.
- It limits the time and size of a response, and refuses schema keywords it does not use.

Secrets are recognised by the name of their field, so a secret under an unusual name is saved. These parts are saved in the local database as they are:

- **Responses.** The last 20 results of each check keep the response, up to 256 KB, so it can be shown next to the expected one. Delete a check to remove its responses.
- **Addresses**, including the query string. If an API takes its key in the address, that key is saved and shown.
- **Bodies of the type text.**

To share the app inside a trusted network, put it behind a proxy that adds a login, and list its host name in `API_CONTRACT_GATE_ALLOWED_HOSTS`. All settings are in [`.env.example`](.env.example).

For an API with a private certificate authority, start the app with `NODE_EXTRA_CA_CERTS=/path/to/ca.pem`.

To report a vulnerability, use **Report a vulnerability** on the Security tab of the repository instead of a public issue.

## Limits

- Files cannot be sent, and a token is not fetched or renewed for you.
- Values, formats and allowed value lists are not checked.
- Each check covers one response shape.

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
