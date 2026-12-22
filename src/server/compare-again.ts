import type { Check, Run } from "@/core/contracts/types";
import { compareResponse } from "@/core/validation/run-validation";
import { getRun, listRuns, saveRun } from "@/server/repositories/runs";

/**
 * Compares the last response with an expected response that was just changed.
 * Otherwise the result would describe a version that no longer applies. Calling
 * the API instead could change data, and nobody asked for that.
 */
export function compareAgain(before: Check, after: Check): Run | null {
  if (after.current.id === before.current.id) return null;

  const [latest] = listRuns(after.id, 1);
  const run = latest ? getRun(latest.id) : null;
  const wasCompared = run?.status === "passed" || run?.status === "contract_failed";
  if (!run || !wasCompared || run.responseText === null) return null;

  // The response of one API says nothing about another.
  const sameRequest =
    before.request.url === after.request.url &&
    before.request.method === after.request.method;
  if (run.targetUrl !== null && !sameRequest) return null;

  const { responseText } = run;
  return saveRun({
    ...compareResponse(
      after.current.schema,
      JSON.parse(responseText.trim()) as unknown,
      responseText,
    ),
    checkId: after.id,
    revisionId: after.current.id,
    method: run.method,
    targetUrl: run.targetUrl,
    httpStatus: run.httpStatus,
    durationMs: run.durationMs,
    headerNames: run.headerNames,
    detail:
      "The last response was compared again because you changed what you expect. The API was not called.",
  });
}
