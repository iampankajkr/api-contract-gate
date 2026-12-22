import { NextResponse } from "next/server";

import { ApiError, respond } from "@/server/api";
import { deleteContract, getContract } from "@/server/repositories/contracts";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function notFound(): ApiError {
  return new ApiError("CONTRACT_NOT_FOUND", "Contract not found", 404);
}

export function GET(_request: Request, context: RouteContext) {
  return respond(async () => {
    const { id } = await context.params;
    const contract = getContract(id);
    if (!contract) throw notFound();
    return NextResponse.json(contract);
  });
}

export function DELETE(_request: Request, context: RouteContext) {
  return respond(async () => {
    const { id } = await context.params;
    if (!deleteContract(id)) throw notFound();
    return new Response(null, { status: 204 });
  });
}
