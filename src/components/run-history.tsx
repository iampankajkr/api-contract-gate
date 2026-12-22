import Link from "next/link";

import { countLabel, formatTime } from "@/components/format";
import { StatusBadge } from "@/components/status-badge";
import type { ValidationRunSummary } from "@/core/contracts/types";

export const HISTORY_LIMIT = 20;

export function RunHistory({ runs }: { runs: ValidationRunSummary[] }) {
  return (
    <section aria-labelledby="history-title" className="card">
      <h2 id="history-title">Reports</h2>
      {runs.length === 0 ? (
        <p className="section-copy">
          No checks yet. Each check you run is saved here.
        </p>
      ) : (
        <>
          <ul className="run-list">
            {runs.map((run) => (
              <li key={run.id}>
                <Link className="run-row" href={`/runs/${run.id}`}>
                  <StatusBadge status={run.status} />
                  <span className="run-main">
                    <code>{run.targetUrl}</code>
                    <span className="muted">
                      {formatTime(run.createdAt)} · Revision {run.revisionNumber}
                      {run.mismatchCount > 0
                        ? ` · ${countLabel(run.mismatchCount, "problem")}`
                        : ""}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {runs.length === HISTORY_LIMIT ? (
            <p className="section-copy">Showing the latest {HISTORY_LIMIT}.</p>
          ) : null}
        </>
      )}
    </section>
  );
}
