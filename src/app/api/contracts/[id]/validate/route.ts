import { NextResponse } from "next/server";

import { checkHeaders, InvalidHeaderError } from "@/core/http/request-headers";
import {
  InvalidTargetUrlError,
  runValidation,
  type RunOutcome,
} from "@/core/validation/run-validation";
import { ApiError, readJsonObject, respond } from "@/server/api";
import { getContract } from "@/server/repositories/contracts";
import { saveValidationRun } from "@/server/repositories/runs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function builtInSampleUrl(mode: "broken" | "corrected"): string {
  const origin = (
    process.env.API_CONTRACT_GATE_INTERNAL_ORIGIN ??
    `http://127.0.0.1:${process.env.PORT ?? "3000"}`
  ).replace(/\/$/, "");

  return `${origin}/api/sample/orders/ORD-1001?mode=${mode}`;
}

/** Inside a container, localhost is the container and not the user's machine. */
function explainContainerLocalhost(
  outcome: RunOutcome,
  targetUrl: string,
): string | null {
  const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(
    new URL(targetUrl).hostname,
  );
  return process.env.API_CONTRACT_GATE_CONTAINER === "1" &&
    outcome.status === "network_failed" &&
    isLoopback
    ? "The app runs in a container, where localhost is the container itself. To reach an API on your machine, use host.docker.internal in place of localhost."
    : outcome.detail;
}

export function POST(request: Request, context: RouteContext) {
  return respond(async () => {
    const { id } = await context.params;
    const contract = getContract(id);
    if (!contract) {
      throw new ApiError("CONTRACT_NOT_FOUND", "Contract not found", 404);
    }

    const body = await readJsonObject(request);
    const targetUrl =
      body.sampleMode === "broken" || body.sampleMode === "corrected"
        ? builtInSampleUrl(body.sampleMode)
        : typeof body.targetUrl === "string"
          ? body.targetUrl.trim()
          : "";
    if (!targetUrl) {
      throw new ApiError("INVALID_TARGET_URL", "Enter the URL to check.", 400);
    }

    let headers: Record<string, string>;
    let outcome: RunOutcome;
    try {
      headers = checkHeaders(body.headers);
      outcome = await runValidation({
        targetUrl,
        headers,
        schema: contract.currentRevision.schema,
      });
    } catch (error) {
      if (error instanceof InvalidTargetUrlError) {
        throw new ApiError("INVALID_TARGET_URL", error.message, 400);
      }
      if (error instanceof InvalidHeaderError) {
        throw new ApiError("INVALID_HEADERS", error.message, 400);
      }
      throw error;
    }

    const run = saveValidationRun({
      ...outcome,
      contractId: contract.id,
      revisionId: contract.currentRevision.id,
      targetUrl,
      detail: explainContainerLocalhost(outcome, targetUrl),
      headerNames: Object.keys(headers),
    });

    return NextResponse.json(
      {
        runId: run.id,
        status: run.status,
        mismatchCount: run.mismatchCount,
        reportUrl: `/runs/${run.id}`,
      },
      { status: 201 },
    );
  });
}
