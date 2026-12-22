import { NextResponse } from "next/server";

import {
  ApiError,
  readContractContent,
  readJsonObject,
  respond,
} from "@/server/api";
import {
  createContract,
  listContracts,
} from "@/server/repositories/contracts";

const MAX_NAME_LENGTH = 120;
const MAX_REFERENCE_LENGTH = 60;

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ contracts: listContracts() });
}

export function POST(request: Request) {
  return respond(async () => {
    const body = await readJsonObject(request);

    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      throw new ApiError("INVALID_NAME", "Contract name is required", 400);
    }
    if (name.length > MAX_NAME_LENGTH) {
      throw new ApiError(
        "INVALID_NAME",
        `Contract name must be at most ${MAX_NAME_LENGTH} characters`,
        400,
      );
    }

    const reference = body.ticketReference ?? "";
    if (
      typeof reference !== "string" ||
      reference.trim().length > MAX_REFERENCE_LENGTH
    ) {
      throw new ApiError(
        "INVALID_TICKET_REFERENCE",
        `Ticket reference must be text of at most ${MAX_REFERENCE_LENGTH} characters`,
        400,
      );
    }

    const contract = createContract({
      name,
      ticketReference: reference.trim() || undefined,
      ...readContractContent(body),
    });

    return NextResponse.json(contract, { status: 201 });
  });
}
