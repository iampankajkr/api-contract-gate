import { NextResponse } from "next/server";

import { getRun } from "@/server/repositories/runs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const run = getRun(id);

  if (!run) {
    return NextResponse.json(
      {
        error: {
          code: "RUN_NOT_FOUND",
          message: "This run does not exist.",
        },
      },
      { status: 404 },
    );
  }

  return NextResponse.json(run);
}
