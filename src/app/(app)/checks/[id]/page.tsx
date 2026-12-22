import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ComparePanel } from "@/components/compare-panel";
import { JsonView } from "@/components/json-view";
import { LocalTime } from "@/components/local-time";
import { ResultLabel } from "@/components/result-label";
import { ResultView } from "@/components/result-view";
import { RulesTable } from "@/components/rules-table";
import type { Check, RunSummary } from "@/core/contracts/types";
import { jsonLines } from "@/core/json/json-lines";
import { expectedOrder } from "@/sample/order-payloads";
import { getCheck } from "@/server/repositories/checks";
import { getRun, HISTORY_LIMIT, listRuns } from "@/server/repositories/runs";

export const dynamic = "force-dynamic";

const TABS = { result: "Result", expected: "Expected response", history: "History" };
type Tab = keyof typeof TABS;

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  return { title: getCheck((await params).id)?.name ?? "Not found" };
}

function ExpectedTab({ check }: { check: Check }) {
  return (
    <>
      <div className="section-head tab-intro">
        <p className="hint">
          Field names and types are compared, not values. Version{" "}
          {check.current.version}, saved{" "}
          <LocalTime value={check.current.createdAt} />.
        </p>
        <Link className="button" href={`/checks/${check.id}/edit`}>
          Edit expected response
        </Link>
      </div>
      <div className="expected-grid">
        <section>
          <h3>Expected response</h3>
          <JsonView
            label="Expected response"
            {...jsonLines(check.current.expected, { limit: 1_500 })}
          />
        </section>
        <section>
          <h3>What is checked</h3>
          <RulesTable schema={check.current.schema} />
        </section>
      </div>
      <details className="run-details">
        <summary>View as JSON Schema</summary>
        <pre className="json-view" tabIndex={0}>
          {JSON.stringify(check.current.schema, null, 2)}
        </pre>
      </details>
    </>
  );
}

function HistoryTab({ runs }: { runs: RunSummary[] }) {
  if (runs.length === 0) {
    return <div className="placeholder">Every comparison is listed here.</div>;
  }
  return (
    <>
      <div className="table-scroll">
        <table className="checks-table">
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Result</th>
              <th scope="col">HTTP status</th>
              <th scope="col">Response from</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr key={run.id}>
                <th scope="row">
                  <Link href={`/runs/${run.id}`}>
                    <LocalTime value={run.createdAt} />
                  </Link>
                </th>
                <td><ResultLabel outcome={run} /></td>
                <td>{run.httpStatus ?? "–"}</td>
                <td>
                  {run.targetUrl ? (
                    <code>{run.method} {run.targetUrl}</code>
                  ) : (
                    "Pasted"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {runs.length === HISTORY_LIMIT ? (
        <p className="hint">Showing the latest {HISTORY_LIMIT} comparisons.</p>
      ) : null}
    </>
  );
}

export default async function CheckPage({ params, searchParams }: PageProps) {
  const check = getCheck((await params).id);
  if (!check) notFound();

  const requested = (await searchParams).tab;
  const tab: Tab =
    requested === "expected" || requested === "history" ? requested : "result";
  const runs = listRuns(check.id);
  const latest = runs[0] ? getRun(runs[0].id) : null;

  return (
    <div className="page">
      <header className="page-head">
        <h1>{check.name}</h1>
        <Link className="button" href={`/checks/${check.id}/edit`}>Edit</Link>
      </header>

      <ComparePanel
        checkId={check.id}
        isSample={
          JSON.stringify(check.current.expected) ===
          JSON.stringify(expectedOrder)
        }
        key={check.id}
        needsAccess={latest?.httpStatus === 401 || latest?.httpStatus === 403}
        request={check.request}
        startWith={
          (latest ? latest.targetUrl : check.request.url) ? "api" : "paste"
        }
      />

      <nav aria-label="Views of this check" className="tabs">
        {(Object.keys(TABS) as Tab[]).map((key) => (
          <Link
            aria-current={key === tab ? "page" : undefined}
            href={`/checks/${check.id}${key === "result" ? "" : `?tab=${key}`}`}
            key={key}
            scroll={false}
          >
            {TABS[key]}
          </Link>
        ))}
      </nav>

      {tab === "result" ? (
        <div className="result-panel">
          {latest?.isCurrent ? (
            <ResultView key={latest.id} run={latest} />
          ) : (
            <div className="placeholder">
              {latest
                ? "You changed what you expect, so the last result no longer applies. Call the API or paste a response above to compare again."
                : "Your expected response is saved. Call the API or paste a response above, and the differences will show here."}
            </div>
          )}
        </div>
      ) : tab === "expected" ? (
        <ExpectedTab check={check} />
      ) : (
        <HistoryTab runs={runs} />
      )}
    </div>
  );
}
