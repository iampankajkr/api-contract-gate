import Link from "next/link";

import { formatTime } from "@/components/format";
import { MismatchList } from "@/components/mismatch-list";
import { StatusBadge } from "@/components/status-badge";
import type {
  ValidationRunWithContract,
  ValidationStatus,
} from "@/core/contracts/types";

const summaries: Record<ValidationStatus, { title: string; copy: string }> = {
  passed: {
    title: "The API matches the contract",
    copy: "Every required field is present and has the right type.",
  },
  contract_failed: {
    title: "The API does not match the contract",
    copy: "The endpoint returned JSON, but some fields are missing or have the wrong type.",
  },
  http_failed: {
    title: "The API did not return a success status",
    copy: "Only a successful (2xx) response can be checked against the contract.",
  },
  network_failed: {
    title: "The API could not be reached",
    copy: "The endpoint did not answer or took too long.",
  },
  parse_failed: {
    title: "The API did not return JSON",
    copy: "The response body is not valid JSON.",
  },
  too_large: {
    title: "The response is too large to check",
    copy: "The response passed the size limit.",
  },
};

export function ReportView({ run }: { run: ValidationRunWithContract }) {
  const { title, copy } = summaries[run.status];

  return (
    <div className="stack">
      {!run.isCurrent ? (
        <div className="notice" role="note">
          <strong>The contract has changed since this check.</strong> This report
          is for revision {run.revisionNumber}. Run the check again to test the
          current revision.
        </div>
      ) : null}

      <section
        className={`report-hero ${run.status === "passed" ? "report-passed" : "report-failed"}`}
      >
        <StatusBadge status={run.status} />
        <h1>{title}</h1>
        <p>{run.detail ?? copy}</p>
      </section>

      <MismatchList mismatches={run.mismatches} total={run.mismatchCount} />

      <section aria-labelledby="evidence-title" className="card">
        <h2 id="evidence-title">What was checked</h2>
        <dl className="evidence">
          <div>
            <dt>URL</dt>
            <dd><code>{run.targetUrl}</code></dd>
          </div>
          <div>
            <dt>Contract</dt>
            <dd>
              <Link className="text-link" href={`/contracts/${run.contractId}`}>
                {run.contractName}
              </Link>
              , revision {run.revisionNumber}
              {run.isCurrent ? " (current)" : ""}
            </dd>
          </div>
          <div>
            <dt>HTTP status</dt>
            <dd>{run.httpStatus ?? "No response"}</dd>
          </div>
          <div>
            <dt>Request headers</dt>
            <dd>{run.headerNames.join(", ") || "None added"}</dd>
          </div>
          <div>
            <dt>Time taken</dt>
            <dd>{run.durationMs.toLocaleString("en")} ms</dd>
          </div>
          <div>
            <dt>Checked at</dt>
            <dd>{formatTime(run.createdAt)}</dd>
          </div>
          <div>
            <dt>Contract fingerprint (SHA-256)</dt>
            <dd><code>{run.schemaHash}</code></dd>
          </div>
        </dl>
        <details className="schema-details">
          <summary>View the rules used for this check</summary>
          <pre className="code-panel" tabIndex={0}>
            {JSON.stringify(run.schema, null, 2)}
          </pre>
        </details>
      </section>
    </div>
  );
}
