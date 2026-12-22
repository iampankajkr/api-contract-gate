import type {
  JsonSchema,
  ValidationMismatch,
  ValidationStatus,
} from "@/core/contracts/types";
import { BodyTooLargeError, readLimitedText } from "@/core/http/read-limited";
import { validateResponse } from "@/core/validation/validate-response";

export const REQUEST_TIMEOUT_MS = 10_000;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_URL_LENGTH = 4_096;

export interface RunOutcome {
  status: ValidationStatus;
  httpStatus: number | null;
  durationMs: number;
  mismatches: ValidationMismatch[];
  mismatchCount: number;
  detail: string | null;
}

export interface RunValidationInput {
  targetUrl: string;
  schema: JsonSchema;
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxResponseBytes?: number;
  fetchImpl?: typeof fetch;
}

export class InvalidTargetUrlError extends Error {}

export function parseTargetUrl(targetUrl: string): URL {
  if (targetUrl.length > MAX_URL_LENGTH) {
    throw new InvalidTargetUrlError("The URL is too long.");
  }

  let url: URL | null = null;
  try {
    url = new URL(targetUrl);
  } catch {
    // Reported below together with unsupported schemes such as "localhost:".
  }

  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) {
    throw new InvalidTargetUrlError(
      "Enter a full URL that starts with http:// or https://.",
    );
  }
  if (url.username || url.password) {
    throw new InvalidTargetUrlError(
      "Remove the username and password from the URL. Reports store the URL, so send credentials as a request header instead.",
    );
  }

  return url;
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
    return `The HTTPS certificate was not accepted (${code}). For a private certificate authority, start the app with NODE_EXTRA_CA_CERTS.`;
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

function describeHttpFailure(response: Response): string {
  const { status } = response;
  if (status >= 300 && status < 400) {
    const location = response.headers.get("location")?.slice(0, 500);
    return `The API answered with a redirect${location ? ` to ${location}` : ""}. Redirects are not followed, so use the final URL.`;
  }
  if (status === 401 || status === 403) {
    return "The API refused access. Add the credentials it needs, such as an Authorization header, under Request headers.";
  }
  if (status === 404) {
    return "The API has nothing at this address. Check the path and any ID in the URL.";
  }
  return "Only a successful (2xx) response can be checked against the contract.";
}

export async function runValidation({
  targetUrl,
  schema,
  headers = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
  maxResponseBytes = MAX_RESPONSE_BYTES,
  fetchImpl = fetch,
}: RunValidationInput): Promise<RunOutcome> {
  const url = parseTargetUrl(targetUrl);
  const startedAt = performance.now();
  let httpStatus: number | null = null;

  function outcome(
    status: ValidationStatus,
    details: Partial<RunOutcome> = {},
  ): RunOutcome {
    return {
      status,
      httpStatus,
      durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
      mismatches: [],
      mismatchCount: 0,
      detail: null,
      ...details,
    };
  }

  let responseText: string;
  try {
    const requestHeaders = new Headers({ accept: "application/json" });
    for (const [name, value] of Object.entries(headers)) {
      requestHeaders.set(name, value);
    }

    const response = await fetchImpl(url, {
      cache: "no-store",
      headers: requestHeaders,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    httpStatus = response.status;

    if (!response.ok) {
      const detail = describeHttpFailure(response);
      await response.body?.cancel().catch(() => undefined);
      return outcome("http_failed", { detail });
    }

    responseText = await readLimitedText(response, maxResponseBytes);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return outcome("too_large", {
        detail: `The response is larger than ${maxResponseBytes / 1024 / 1024} MB. Use a request that returns less data, such as a single page of results.`,
      });
    }
    return outcome("network_failed", {
      detail: describeNetworkError(error, url, timeoutMs),
    });
  }

  let body: unknown;
  try {
    body = JSON.parse(responseText) as unknown;
  } catch {
    return outcome("parse_failed", {
      detail: responseText.trim()
        ? "The response body is not valid JSON. A login page or an HTML error page is a common cause."
        : "The response body was empty.",
    });
  }

  const { valid, mismatches, mismatchCount } = validateResponse(schema, body);
  return outcome(valid ? "passed" : "contract_failed", {
    mismatches,
    mismatchCount,
  });
}
