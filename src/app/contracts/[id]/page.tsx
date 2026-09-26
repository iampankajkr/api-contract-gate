import Link from "next/link";
import { notFound } from "next/navigation";

import { ValidationRunner } from "@/components/validation-runner";
import { getContract } from "@/server/repositories/contracts";

export const dynamic = "force-dynamic";

export default async function ContractDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const contract = getContract(id);
  if (!contract) notFound();

  return (
    <main className="app-shell">
      <nav className="topbar">
        <Link className="brand" href="/">
          <span className="brand-mark">AC</span>
          <span>API Contract Gate</span>
        </Link>
        <span className="local-pill">Local workspace</span>
      </nav>

      <div className="details-shell">
        <Link className="back-link" href="/">← All contracts</Link>
        <header className="contract-header">
          <div>
            <p className="eyebrow">{contract.ticketReference ?? "API contract"}</p>
            <h1>{contract.name}</h1>
            <p>Test a live response against the approved shape below.</p>
          </div>
          <div className="revision-lockup">
            <span>Current</span>
            <strong>Revision {contract.currentRevision.revision}</strong>
            <code>{contract.currentRevision.schemaHash.slice(0, 12)}…</code>
          </div>
        </header>

        <div className="details-grid">
          <ValidationRunner contractId={contract.id} />
          <section className="contract-evidence-card">
            <div className="section-heading-row">
              <div>
                <p className="eyebrow">Approved response</p>
                <h2>Expected JSON</h2>
              </div>
            </div>
            <pre className="code-panel">{JSON.stringify(contract.currentRevision.expected, null, 2)}</pre>
            <details>
              <summary>View inferred JSON Schema</summary>
              <pre className="code-panel">{JSON.stringify(contract.currentRevision.schema, null, 2)}</pre>
            </details>
          </section>
        </div>
      </div>
    </main>
  );
}
