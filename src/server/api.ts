import { NextResponse } from "next/server";

import {
  parseContractSchema,
  parseExpectedJson,
} from "@/core/contracts/parse-contract";
import { inferSchema } from "@/core/contracts/infer-schema";
import type { JsonSchema, JsonValue } from "@/core/contracts/types";
import { BodyTooLargeError, readLimitedText } from "@/core/http/read-limited";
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

/** Reads the example and its rules. Rules are inferred when none are sent. */
export function readContractContent(body: Record<string, unknown>): {
  expected: JsonValue;
  schema: JsonSchema;
} {
  const example = parseExpectedJson(
    typeof body.expectedJsonText === "string" ? body.expectedJsonText : "",
  );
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
      `The example breaks its own rules: ${first.path} is ${first.actual}, but the rule expects ${first.expected}. Change the rule or the example.`,
      400,
    );
  }
  return { expected: example.value, schema: schema.value };
}
