import { NextResponse } from "next/server";

import { inferSchema } from "@/core/contracts/infer-schema";
import type { JsonValue } from "@/core/contracts/types";
import {
  createContract,
  listContracts,
} from "@/server/repositories/contracts";

interface CreateContractBody {
  name?: unknown;
  ticketReference?: unknown;
  expectedJsonText?: unknown;
}

function errorResponse(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function GET() {
  return NextResponse.json({ contracts: listContracts() });
}

export async function POST(request: Request) {
  let body: CreateContractBody;

  try {
    const decoded: unknown = await request.json();
    if (
      decoded === null ||
      typeof decoded !== "object" ||
      Array.isArray(decoded)
    ) {
      return errorResponse(
        "INVALID_REQUEST",
        "Request body must be a JSON object",
        400,
      );
    }
    body = decoded as CreateContractBody;
  } catch {
    return errorResponse("INVALID_REQUEST", "Request body must be valid JSON", 400);
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) {
    return errorResponse("INVALID_NAME", "Contract name is required", 400);
  }

  if (
    typeof body.ticketReference !== "undefined" &&
    typeof body.ticketReference !== "string"
  ) {
    return errorResponse(
      "INVALID_TICKET_REFERENCE",
      "Ticket reference must be text",
      400,
    );
  }

  if (
    typeof body.expectedJsonText !== "string" ||
    !body.expectedJsonText.trim()
  ) {
    return errorResponse(
      "INVALID_EXPECTED_JSON",
      "Expected JSON cannot be empty",
      400,
    );
  }

  let expected: JsonValue;
  try {
    expected = JSON.parse(body.expectedJsonText) as JsonValue;
  } catch {
    return errorResponse(
      "INVALID_EXPECTED_JSON",
      "Expected JSON must be valid JSON",
      400,
    );
  }

  const schema = inferSchema(expected);
  const contract = createContract({
    name,
    ticketReference:
      typeof body.ticketReference === "string"
        ? body.ticketReference.trim() || undefined
        : undefined,
    expected,
    schema,
  });

  return NextResponse.json(contract, { status: 201 });
}
