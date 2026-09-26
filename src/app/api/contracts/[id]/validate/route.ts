import { NextResponse } from "next/server";

import { runValidation } from "@/core/validation/run-validation";
import { getContract } from "@/server/repositories/contracts";
import { saveValidationRun } from "@/server/repositories/runs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function errorResponse(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const contract = getContract(id);

  if (!contract) {
    return errorResponse("CONTRACT_NOT_FOUND", "Contract not found", 404);
  }

  let targetUrl: string;
  try {
    const body = (await request.json()) as { targetUrl?: unknown };
    targetUrl = typeof body.targetUrl === "string" ? body.targetUrl.trim() : "";
  } catch {
    return errorResponse("INVALID_REQUEST", "Request body must be valid JSON", 400);
  }

  if (!targetUrl) {
    return errorResponse("INVALID_TARGET_URL", "Target URL is required", 400);
  }

  try {
    const result = await runValidation({
      targetUrl,
      schema: contract.currentRevision.schema,
    });
    const run = saveValidationRun({
      contractId: contract.id,
      revisionId: contract.currentRevision.id,
      targetUrl,
      status: result.status,
      httpStatus: result.httpStatus,
      durationMs: result.durationMs,
      mismatches: result.mismatches,
    });

    return NextResponse.json(
      { runId: run.id, reportUrl: `/runs/${run.id}` },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof Error && error.message.includes("http or https")) {
      return errorResponse("INVALID_TARGET_URL", error.message, 400);
    }
    throw error;
  }
}
