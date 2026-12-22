import { NextResponse } from "next/server";

import { fetchJson } from "@/core/validation/run-validation";
import {
  readApiRequest,
  readJsonObject,
  requireSendable,
  respond,
} from "@/server/api";
import { explainFailure, routeRequest } from "@/server/call-api";

/** Sends a request once and returns the answer. Nothing is saved. */
export function POST(incoming: Request) {
  return respond(async () => {
    const request = readApiRequest((await readJsonObject(incoming)).request);
    requireSendable(request);

    const outcome = await fetchJson({ request: routeRequest(request, incoming) });
    const { status, httpStatus, durationMs, responseText } = outcome;
    return NextResponse.json({
      ok: status === "received",
      httpStatus,
      durationMs,
      detail: explainFailure(outcome, request.url),
      ...(outcome.status === "received"
        ? { response: outcome.body }
        : { responseText }),
    });
  });
}
