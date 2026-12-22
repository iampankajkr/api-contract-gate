import { NextResponse } from "next/server";

import { hashSchema } from "@/core/contracts/hash-schema";
import {
  ApiError,
  readContractContent,
  readJsonObject,
  respond,
} from "@/server/api";
import { createRevision, getContract } from "@/server/repositories/contracts";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export function POST(request: Request, context: RouteContext) {
  return respond(async () => {
    const { id } = await context.params;
    const contract = getContract(id);
    if (!contract) {
      throw new ApiError("CONTRACT_NOT_FOUND", "Contract not found", 404);
    }

    const { expected, schema } = readContractContent(
      await readJsonObject(request),
    );
    const current = contract.currentRevision;
    if (
      hashSchema(schema) === current.schemaHash &&
      JSON.stringify(expected) === JSON.stringify(current.expected)
    ) {
      throw new ApiError(
        "NO_CHANGES",
        `Nothing has changed since revision ${current.revision}`,
        409,
      );
    }

    return NextResponse.json(createRevision(id, expected, schema), {
      status: 201,
    });
  });
}
