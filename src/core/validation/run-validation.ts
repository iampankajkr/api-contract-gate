import type {
  JsonSchema,
  ValidationMismatch,
  ValidationStatus,
} from "@/core/contracts/types";
import { validateResponse } from "@/core/validation/validate-response";

export interface RunOutcome {
  status: ValidationStatus;
  httpStatus: number | null;
  durationMs: number;
  mismatches: ValidationMismatch[];
}

export interface RunValidationInput {
  targetUrl: string;
  schema: JsonSchema;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function durationSince(startedAt: number): number {
  return Math.max(0, Math.round(performance.now() - startedAt));
}

function outcome(
  status: ValidationStatus,
  startedAt: number,
  httpStatus: number | null = null,
  mismatches: ValidationMismatch[] = [],
): RunOutcome {
  return {
    status,
    httpStatus,
    durationMs: durationSince(startedAt),
    mismatches,
  };
}

function parseTargetUrl(targetUrl: string): URL {
  let url: URL;

  try {
    url = new URL(targetUrl);
  } catch {
    throw new Error("Target URL must be a valid http or https URL");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Target URL must use http or https");
  }

  return url;
}

export async function runValidation({
  targetUrl,
  schema,
  timeoutMs = 5_000,
  fetchImpl = fetch,
}: RunValidationInput): Promise<RunOutcome> {
  const url = parseTargetUrl(targetUrl);
  const startedAt = performance.now();
  let response: Response;

  try {
    response = await fetchImpl(url, {
      headers: { accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return outcome("network_failed", startedAt);
  }

  if (!response.ok) {
    return outcome("http_failed", startedAt, response.status);
  }

  let responseText: string;
  try {
    responseText = await response.text();
  } catch {
    return outcome("network_failed", startedAt, response.status);
  }

  let body: unknown;
  try {
    body = JSON.parse(responseText) as unknown;
  } catch {
    return outcome("parse_failed", startedAt, response.status);
  }

  const validation = validateResponse(schema, body);
  return validation.valid
    ? outcome("passed", startedAt, response.status)
    : outcome(
        "contract_failed",
        startedAt,
        response.status,
        validation.mismatches,
      );
}
