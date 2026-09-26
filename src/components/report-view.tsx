import Link from "next/link";

import { MismatchList } from "@/components/mismatch-list";
import { StatusBadge } from "@/components/status-badge";
import type { ValidationRunWithContract } from "@/core/contracts/types";

function statusExplanation(run: ValidationRunWithContract): string {
  switch (run.status) {
    case "passed":
      return "The response satisfies every rule in the approved contract.";
    case "contract_failed":
      return "The endpoint responded with JSON, but the response does not match the approved contract.";
    case "http_failed":
      return `The endpoint returned HTTP ${run.httpStatus ?? "error"}.`;
    case "network_failed":
      return "The endpoint could not be reached or timed out.";
    case "parse_failed":
      return "The response body was not valid JSON.";
  }
}

export function ReportView({ run }: { run: ValidationRunWithContract }) {
  const passed = run.status === "passed";

  return (
    <div className="report-layout">
      {!run.isCurrent ? (
        <div className="stale-warning" role="alert">
          <strong>This result is from an older contract revision.</strong>
          <span>Run validation again before treating it as current evidence.</span>
        </div>
      ) : null}

      <section className={`report-hero ${passed ? "report-passed" : "report-failed"}`}>
        <div>
          <p className="eyebrow">Validation report</p>
          <h1>{passed ? "Contract satisfied." : "Gate not cleared."}</h1>
          <p>{statusExplanation(run)}</p>
        </div>
        <div className="report-status-stack">
          <StatusBadge status={run.status} />
          <span>{run.durationMs} ms</span>
        </div>
      </section>

      <section className="report-section evidence-grid">
        <div className="evidence-item evidence-wide">
          <span>Target endpoint</span>
          <code>{run.targetUrl}</code>
        </div>
        <div className="evidence-item">
          <span>Contract</span>
          <Link href={`/contracts/${run.contractId}`}>{run.contractName}</Link>
        </div>
        <div className="evidence-item">
          <span>Revision</span>
          <strong>Revision {run.revisionNumber}</strong>
        </div>
        <div className="evidence-item evidence-wide">
          <span>Schema SHA-256</span>
          <code className="hash-value">{run.schemaHash}</code>
        </div>
        <div className="evidence-item">
          <span>HTTP status</span>
          <strong>{run.httpStatus ?? "Not available"}</strong>
        </div>
        <div className="evidence-item">
          <span>Recorded</span>
          <strong>{new Date(run.createdAt).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}</strong>
        </div>
      </section>

      {run.isCurrent ? (
        <div className="current-proof">
          <span className="proof-dot" />
          <div>
            <strong>Current approved revision</strong>
            <span>This run is bound to the contract&apos;s latest schema hash.</span>
          </div>
        </div>
      ) : null}

      <MismatchList mismatches={run.mismatches} />
    </div>
  );
}
