import { NextResponse } from "next/server";

import { getContract } from "@/server/repositories/contracts";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const contract = getContract(id);

  if (!contract) {
    return NextResponse.json(
      {
        error: {
          code: "CONTRACT_NOT_FOUND",
          message: "Contract not found",
        },
      },
      { status: 404 },
    );
  }

  return NextResponse.json(contract);
}
