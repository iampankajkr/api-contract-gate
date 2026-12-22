import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppHeader } from "@/components/app-header";
import { DeleteContract } from "@/components/delete-contract";
import { HISTORY_LIMIT, RunHistory } from "@/components/run-history";
import { ValidationRunner } from "@/components/validation-runner";
import { listFields } from "@/core/contracts/schema-fields";
import { expectedOrder } from "@/sample/order-payloads";
import { getContract } from "@/server/repositories/contracts";
import { getValidationRun, listValidationRuns } from "@/server/repositories/runs";

export const dynamic = "force-dynamic";

const SAMPLE_PATH = "/api/sample/orders/";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return { title: getContract(id)?.name ?? "Not found" };
}

export default async function ContractDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const contract = getContract((await params).id);
  if (!contract) notFound();

  const { currentRevision } = contract;
  const runs = listValidationRuns(contract.id, HISTORY_LIMIT);
  // "Check again" on a report brings its URL along by run ID, which keeps the
  // URL itself out of the browser history.
  const { from } = await searchParams;
  const repeated = typeof from === "string" ? getValidationRun(from) : null;
  const lastTargetUrl = [
    ...(repeated?.contractId === contract.id ? [repeated] : []),
    ...runs,
  ].find(({ targetUrl }) => !targetUrl.includes(SAMPLE_PATH))?.targetUrl;
  const optional = listFields(currentRevision.schema).filter(
    (field) => field.required === false,
  );

  return (
    <>
      <AppHeader />
      <main className="page">
        <Link className="back-link" href="/">← All contracts</Link>
        <div className="contract-header">
          <div>
            <h1>{contract.name}</h1>
            <p className="lead">
              {contract.ticketReference ? `${contract.ticketReference} · ` : ""}
              Revision {currentRevision.revision}
            </p>
          </div>
          <div className="contract-actions">
            <Link
              className="button button-secondary"
              href={`/contracts/${contract.id}/edit`}
            >
              Change contract
            </Link>
            <DeleteContract contractId={contract.id} />
          </div>
        </div>

        <div className="details-grid">
          <div className="stack">
            <ValidationRunner
              contractId={contract.id}
              lastTargetUrl={lastTargetUrl}
              showSamples={
                JSON.stringify(currentRevision.expected) ===
                JSON.stringify(expectedOrder)
              }
            />
            <RunHistory runs={runs} />
          </div>
          <section aria-labelledby="expected-title" className="card">
            <h2 id="expected-title">Expected response</h2>
            <p className="section-copy">
              Field names and types are checked, not values.
              {optional.length > 0
                ? ` Optional: ${optional.map(({ label }) => label).join(", ")}.`
                : " Every field is required."}
            </p>
            <pre className="code-panel" tabIndex={0}>
              {JSON.stringify(currentRevision.expected, null, 2)}
            </pre>
            <details className="schema-details">
              <summary>View as JSON Schema</summary>
              <pre className="code-panel" tabIndex={0}>
                {JSON.stringify(currentRevision.schema, null, 2)}
              </pre>
            </details>
          </section>
        </div>
      </main>
    </>
  );
}
