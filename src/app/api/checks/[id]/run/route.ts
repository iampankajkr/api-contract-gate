import { NextResponse } from "next/server";

import type { Run } from "@/core/contracts/types";
import {
  requestHeaders,
  withoutSecrets,
  type ApiRequest,
} from "@/core/http/api-request";
import { compareResponse, runValidation } from "@/core/validation/run-validation";
import {
  ApiError,
  readApiRequest,
  readJsonObject,
  readPastedResponse,
  requireSendable,
  respond,
} from "@/server/api";
import { explainFailure, routeRequest } from "@/server/call-api";
import { getCheck, saveRequest } from "@/server/repositories/checks";
import { saveRun } from "@/server/repositories/runs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** Adds headers for one run, which is how a script passes its token. */
function addHeaders(request: ApiRequest, headers: unknown): ApiRequest {
  if (headers === undefined) return request;
  if (headers === null || typeof headers !== "object" || Array.isArray(headers)) {
    throw new ApiError(
      "INVALID_REQUEST",
      "headers must be an object of names and values.",
      400,
    );
  }

  const added = Object.entries(headers).map(([name, value]) => ({ name, value }));
  const names = new Set(added.map(({ name }) => name.toLowerCase()));
  const { auth } = request;
  const replacesAuth =
    auth.type !== "none" &&
    names.has(auth.type === "apiKey" ? auth.name.toLowerCase() : "authorization");
  return readApiRequest({
    ...request,
    auth: replacesAuth ? { type: "none" } : auth,
    headers: [
      ...request.headers.filter(({ name }) => !names.has(name.toLowerCase())),
      ...added,
    ],
  });
}

function created({ id, status, mismatchCount }: Run) {
  return NextResponse.json(
    { runId: id, status, mismatchCount, reportUrl: `/runs/${id}` },
    { status: 201 },
  );
}

/** Compares a pasted response, or calls the API and compares what it returns. */
export function POST(incoming: Request, context: RouteContext) {
  return respond(async () => {
    const check = getCheck((await context.params).id);
    if (!check) {
      throw new ApiError("CHECK_NOT_FOUND", "This check does not exist.", 404);
    }

    const body = await readJsonObject(incoming);
    if (body.responseText !== undefined) {
      const pasted = readPastedResponse(body.responseText);
      return created(
        saveRun({
          ...compareResponse(check.current.schema, pasted.body, pasted.text),
          checkId: check.id,
          revisionId: check.current.id,
          method: check.request.method,
          targetUrl: null,
        }),
      );
    }

    const saved =
      body.request === undefined ? check.request : readApiRequest(body.request);
    const request = addHeaders(saved, body.headers);
    requireSendable(request);

    const outcome = await runValidation({
      request: routeRequest(request, incoming),
      schema: check.current.schema,
    });
    const run = saveRun({
      ...outcome,
      checkId: check.id,
      revisionId: check.current.id,
      method: request.method,
      targetUrl: request.url,
      detail: explainFailure(outcome, request.url),
      headerNames: Object.keys(requestHeaders(request)),
    });
    if (
      JSON.stringify(withoutSecrets(saved)) !== JSON.stringify(check.request)
    ) {
      saveRequest(check.id, saved);
    }

    return created(run);
  });
}
