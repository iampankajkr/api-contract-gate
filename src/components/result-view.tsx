import Link from "next/link";

import { Comparison } from "@/components/comparison";
import { countLabel } from "@/components/format";
import { CheckIcon, CrossIcon } from "@/components/icons";
import { LocalTime } from "@/components/local-time";
import { ProblemList } from "@/components/problem-list";
import { resultTitle } from "@/components/result-text";
import { listFields } from "@/core/contracts/schema-fields";
import type { JsonValue, Run } from "@/core/contracts/types";

function explanation(run: Run): string {
  if (run.status === "contract_failed") {
    return "These fields are not what you expect.";
  }
  if (run.status !== "passed") return run.detail ?? "";
  const checked = listFields(run.schema).filter(
    ({ required }) => required !== null,
  ).length;
  return checked > 0
    ? `${countLabel(checked, "field")} checked. Every required field is there and has the right type.`
    : "The response has the right type.";
}

function parseBody(run: Run): JsonValue | undefined {
  if (run.responseText === null) return undefined;
  try {
    return JSON.parse(run.responseText.replace(/^\ufeff/, "")) as JsonValue;
  } catch {
    return undefined;
  }
}

export function ResultView({
  run,
  linkToReport = true,
}: {
  run: Run;
  linkToReport?: boolean;
}) {
  const passed = run.status === "passed";
  const compared = passed || run.status === "contract_failed";
  const body = compared ? parseBody(run) : undefined;

  return (
    <div className="result">
      {run.isCurrent ? null : (
        <p className="notice" role="note">
          You changed the expected response after this comparison. Compare again
          for an up-to-date result.
        </p>
      )}

      <section
        aria-labelledby="result-title"
        className={`result-banner ${passed ? "tone-pass" : "tone-fail"}`}
      >
        <span className="result-icon">
          {passed ? <CheckIcon /> : <CrossIcon />}
        </span>
        <div className="result-text">
          <h2 id="result-title">{resultTitle(run)}</h2>
          <p>{explanation(run)}</p>
          {compared && run.detail ? <p>{run.detail}</p> : null}
          {run.status === "contract_failed" && run.isCurrent ? (
            <p>
              Fix the API and compare again. If the API is right,{" "}
              <Link href={`/checks/${run.checkId}/edit`}>
                change what you expect
              </Link>
              .
            </p>
          ) : null}
        </div>
        <p className="result-time"><LocalTime value={run.createdAt} /></p>
      </section>

      {run.mismatches.length > 0 ? (
        <ProblemList
          linked={body !== undefined}
          mismatches={run.mismatches}
          total={run.mismatchCount}
        />
      ) : null}

      {body !== undefined ? (
        <Comparison
          expected={run.expected}
          mismatches={run.mismatches}
          received={body}
        />
      ) : run.responseText !== null ? (
        <section className="raw-response">
          <h3>What the API sent</h3>
          <pre className="json-view" tabIndex={0}>{run.responseText}</pre>
        </section>
      ) : compared ? (
        <p className="hint">
          The response is not shown because it is large or from an older comparison.
        </p>
      ) : null}

      <details className="run-details">
        <summary>Details</summary>
        <dl>
          {run.targetUrl === null ? (
            <div><dt>Response from</dt><dd>Pasted</dd></div>
          ) : (
            <>
              <div>
                <dt>Request</dt>
                <dd><code>{run.method} {run.targetUrl}</code></dd>
              </div>
              <div><dt>HTTP status</dt><dd>{run.httpStatus ?? "None"}</dd></div>
              <div>
                <dt>Duration</dt>
                <dd>{run.durationMs.toLocaleString("en")} ms</dd>
              </div>
              <div>
                <dt>Headers sent</dt>
                <dd>{run.headerNames.join(", ") || "None added"}</dd>
              </div>
            </>
          )}
          <div>
            <dt>Expected response</dt>
            <dd>
              Version {run.version}, SHA-256 <code>{run.schemaHash}</code>
            </dd>
          </div>
        </dl>
        {linkToReport ? (
          <Link className="text-link" href={`/runs/${run.id}`}>
            Open this result on its own page
          </Link>
        ) : null}
      </details>
    </div>
  );
}
