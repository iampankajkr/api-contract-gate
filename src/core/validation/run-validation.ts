import type {
  JsonSchema,
  ValidationMismatch,
  ValidationStatus,
} from "@/core/contracts/types";
import {
  requestBody,
  requestHeaders,
  type ApiRequest,
  type HttpMethod,
} from "@/core/http/api-request";
import { BodyTooLargeError, readLimitedText } from "@/core/http/read-limited";
import { parseTargetUrl } from "@/core/http/target-url";
import { validateResponse } from "@/core/validation/validate-response";

export const REQUEST_TIMEOUT_MS = 10_000;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
/** Larger responses are checked but not kept for display. */
const MAX_KEPT_JSON_BYTES = 256 * 1024;
const MAX_KEPT_TEXT_LENGTH = 10_000;

export interface RunOutcome {
  status: ValidationStatus;
  httpStatus: number | null;
  durationMs: number;
  mismatches: ValidationMismatch[];
  mismatchCount: number;
  detail: string | null;
  /** What the API sent, when it is small enough to show. */
  responseText: string | null;
}

export interface FetchInput {
  request: ApiRequest;
  timeoutMs?: number;
  maxResponseBytes?: number;
  fetchImpl?: typeof fetch;
}

export type FetchOutcome =
  | (RunOutcome & { status: Exclude<ValidationStatus, "passed" | "contract_failed"> })
  | (Omit<RunOutcome, "status"> & { status: "received"; body: unknown });

export interface RunValidationInput extends FetchInput {
  schema: JsonSchema;
}

function errorCode(error: unknown): string | undefined {
  const cause = error instanceof Error ? error.cause : undefined;
  const source = (cause ?? error) as { code?: unknown } | undefined;
  return typeof source?.code === "string" ? source.code : undefined;
}

function describeNetworkError(error: unknown, url: URL, timeoutMs: number): string {
  if (error instanceof Error && error.name === "TimeoutError") {
    return `No complete response arrived within ${timeoutMs / 1_000} seconds.`;
  }

  const code = errorCode(error);
  if (code === "ECONNREFUSED") {
    return `Nothing is accepting connections at ${url.host}. Check that the API is running and the port is right.`;
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return `The host name ${url.hostname} could not be found. Check the spelling, or your VPN if it is a private host.`;
  }
  if (code && /CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO_/.test(code)) {
    return `The HTTPS certificate was not accepted (${code}). For a private certificate authority, set NODE_EXTRA_CA_CERTS and start again.`;
  }
  if (
    error instanceof Error &&
    error.cause instanceof Error &&
    error.cause.message === "bad port"
  ) {
    return `Port ${url.port} is blocked for HTTP requests. Run the API on another port.`;
  }
  return `The connection failed${code ? ` (${code})` : ""}.`;
}

function describeHttpFailure(response: Response, method: HttpMethod): string {
  const { status } = response;
  if (status >= 300 && status < 400) {
    // The query and the fragment can hold a code or token, and this text is
    // saved and printed.
    const location = response.headers
      .get("location")
      ?.split(/[?#]/)[0]
      .replace(/\/\/[^/]*@/, "//")
      .slice(0, 500);
    return `The API answered with a redirect${location ? ` to ${location}` : ""}. Redirects are not followed, so use the final address.`;
  }
  switch (status) {
    case 400:
    case 415:
    case 422:
      return "The API did not accept the request. Check the body and the headers. Its answer usually says what is wrong.";
    case 401:
    case 403:
      return "The API refused access. Check the details under Authorization, or the login details in the body.";
    case 404:
      return method === "GET"
        ? "The API has nothing at this address for GET. Check the address. If it is right, the API may need another method, such as POST for a login."
        : `The API has nothing at this address for ${method}. Check the address and the method.`;
    case 405:
      return `The API does not accept ${method} at this address. Choose another method.`;
  }
  return status >= 500
    ? "The API failed while it handled the request."
    : "Only a successful (2xx) response can be compared.";
}

function smallEnoughToKeep(json: string): string | null {
  return Buffer.byteLength(json) <= MAX_KEPT_JSON_BYTES ? json : null;
}

/** Sends a request once and reads the JSON, or explains why that failed. */
export async function fetchJson({
  request,
  timeoutMs = REQUEST_TIMEOUT_MS,
  maxResponseBytes = MAX_RESPONSE_BYTES,
  fetchImpl = fetch,
}: FetchInput): Promise<FetchOutcome> {
  const url = parseTargetUrl(request.url);
  const startedAt = performance.now();
  let httpStatus: number | null = null;

  const measured = () => ({
    httpStatus,
    durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
    mismatches: [],
    mismatchCount: 0,
  });

  let responseText: string;
  try {
    const headers = new Headers({ accept: "application/json" });
    for (const [name, value] of Object.entries(requestHeaders(request))) {
      headers.set(name, value);
    }

    const response = await fetchImpl(url, {
      body: requestBody(request),
      cache: "no-store",
      headers,
      method: request.method,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    httpStatus = response.status;

    if (!response.ok) {
      // An error body often names the cause, but the status alone decides.
      const errorText = await readLimitedText(response, maxResponseBytes).catch(
        () => "",
      );
      return {
        ...measured(),
        status: "http_failed",
        detail: describeHttpFailure(response, request.method),
        responseText: errorText.slice(0, MAX_KEPT_TEXT_LENGTH) || null,
      };
    }

    responseText = await readLimitedText(response, maxResponseBytes);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return {
        ...measured(),
        status: "too_large",
        detail: `The response is larger than ${maxResponseBytes / 1024 / 1024} MB. Use a request that returns less data, such as a single page of results.`,
        responseText: null,
      };
    }
    return {
      ...measured(),
      status: "network_failed",
      detail: describeNetworkError(error, url, timeoutMs),
      responseText: null,
    };
  }

  try {
    return {
      ...measured(),
      status: "received",
      detail: null,
      body: JSON.parse(responseText) as unknown,
      responseText: smallEnoughToKeep(responseText),
    };
  } catch {
    const isEmpty = !responseText.trim();
    return {
      ...measured(),
      status: "parse_failed",
      detail: isEmpty
        ? "The response was empty."
        : "The response is not valid JSON. A login page or an HTML error page is a common cause.",
      responseText: isEmpty
        ? null
        : responseText.slice(0, MAX_KEPT_TEXT_LENGTH),
    };
  }
}

function compare(schema: JsonSchema, body: unknown) {
  const { valid, ...problems } = validateResponse(schema, body);
  return {
    status: valid ? ("passed" as const) : ("contract_failed" as const),
    ...problems,
  };
}

/** Calls the API and compares its response with the schema. */
export async function runValidation({
  schema,
  ...input
}: RunValidationInput): Promise<RunOutcome> {
  const outcome = await fetchJson(input);
  if (outcome.status !== "received") return outcome;

  const { body, ...received } = outcome;
  return { ...received, ...compare(schema, body) };
}

/** Compares a response that someone already has. Calls nothing. */
export function compareResponse(
  schema: JsonSchema,
  body: unknown,
  responseText: string,
): RunOutcome {
  return {
    httpStatus: null,
    durationMs: 0,
    detail: null,
    responseText: smallEnoughToKeep(responseText),
    ...compare(schema, body),
  };
}
