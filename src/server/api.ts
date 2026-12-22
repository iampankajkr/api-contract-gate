import { NextResponse } from "next/server";

import {
  parseContractSchema,
  parseJsonText,
} from "@/core/contracts/parse-contract";
import { inferSchema } from "@/core/contracts/infer-schema";
import { defaultCheckName } from "@/core/contracts/check-name";
import type { CheckInput, JsonValue } from "@/core/contracts/types";
import { BodyTooLargeError, readLimitedText } from "@/core/http/read-limited";
import {
  findMissing,
  InvalidRequestError,
  parseApiRequest,
  type ApiRequest,
} from "@/core/http/api-request";
import { InvalidHeaderError } from "@/core/http/request-headers";
import { isJson, maskSecrets } from "@/core/http/secrets";
import { InvalidTargetUrlError } from "@/core/http/target-url";
import { validateResponse } from "@/core/validation/validate-response";

const MAX_REQUEST_BYTES = 2 * 1024 * 1024;

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Turns an ApiError into its JSON response and lets real faults surface. */
export async function respond(
  handler: () => Promise<Response> | Response,
): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return NextResponse.json(
      { error: { code: error.code, message: error.message } },
      { status: error.status },
    );
  }
}

export async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = JSON.parse(await readLimitedText(request, MAX_REQUEST_BYTES));
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      throw new ApiError(
        "REQUEST_TOO_LARGE",
        `Send at most ${MAX_REQUEST_BYTES / 1024 / 1024} MB`,
        413,
      );
    }
    throw new ApiError("INVALID_REQUEST", "Request body must be valid JSON", 400);
  }

  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError(
      "INVALID_REQUEST",
      "Request body must be a JSON object",
      400,
    );
  }
  return body as Record<string, unknown>;
}

const MAX_NAME_LENGTH = 120;

/** Reads a whole check. Rules are inferred when none are sent. */
export function readCheckInput(body: Record<string, unknown>): CheckInput {
  const { name = "" } = body;
  if (typeof name !== "string" || name.trim().length > MAX_NAME_LENGTH) {
    throw new ApiError(
      "INVALID_NAME",
      `The name must be text of at most ${MAX_NAME_LENGTH} characters.`,
      400,
    );
  }

  const request = readApiRequest(body.request ?? {});
  return {
    name: name.trim() || defaultCheckName(request.url),
    request,
    ...readExpectedResponse(body),
  };
}

export function readApiRequest(value: unknown): ApiRequest {
  try {
    return parseApiRequest(value);
  } catch (error) {
    if (error instanceof InvalidTargetUrlError) {
      throw new ApiError("INVALID_TARGET_URL", error.message, 400);
    }
    if (
      error instanceof InvalidRequestError ||
      error instanceof InvalidHeaderError
    ) {
      throw new ApiError("INVALID_REQUEST", error.message, 400);
    }
    throw error;
  }
}

/** Reads a response that was pasted to be compared. */
export function readPastedResponse(value: unknown): {
  body: JsonValue;
  text: string;
} {
  const text = typeof value === "string" ? value.trim() : "";
  const parsed = parseJsonText(text, "Paste the response you want to compare.");
  if (!parsed.ok) throw new ApiError("INVALID_RESPONSE", parsed.message, 400);
  return { body: parsed.value, text };
}

/** Refuses a request that cannot be sent yet and says what to enter. */
export function requireSendable(request: ApiRequest): void {
  if (!request.url) {
    throw new ApiError("INVALID_TARGET_URL", "Enter the API address.", 400);
  }
  const missing = findMissing(request);
  if (missing) throw new ApiError("MISSING_VALUE", missing.message, 400);
}

function readExpectedResponse(
  body: Record<string, unknown>,
): Pick<CheckInput, "expected" | "schema"> {
  const text =
    typeof body.expectedJsonText === "string" ? body.expectedJsonText : "";
  // An example taken from a login response would hold a working token.
  const example = parseJsonText(isJson(text) ? maskSecrets(text) : text);
  if (!example.ok) {
    throw new ApiError("INVALID_EXPECTED_JSON", example.message, 400);
  }

  if (body.schema === undefined) {
    return { expected: example.value, schema: inferSchema(example.value) };
  }

  const schema = parseContractSchema(body.schema);
  if (!schema.ok) {
    throw new ApiError("INVALID_SCHEMA", schema.message, 400);
  }

  const check = validateResponse(schema.value, example.value);
  if (!check.valid) {
    const [first] = check.mismatches;
    throw new ApiError(
      "EXAMPLE_DOES_NOT_MATCH",
      `The rule for ${first.field || "the response"} does not fit your example: the rule says ${first.expected}, the example has ${first.actual}. Change one of them.`,
      400,
    );
  }
  return { expected: example.value, schema: schema.value };
}
