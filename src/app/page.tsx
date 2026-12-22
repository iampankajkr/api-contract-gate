import Link from "next/link";

import { AppHeader } from "@/components/app-header";
import { countLabel } from "@/components/format";
import { StatusBadge } from "@/components/status-badge";
import { listContracts } from "@/server/repositories/contracts";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const contracts = listContracts();

  return (
    <>
      <AppHeader />
      <main className="page">
        <section className="intro">
          <h1>Check that an API returns what you agreed</h1>
          <p className="lead">
            Paste an example of the JSON your frontend needs. Then check a real
            endpoint against it and see which fields are missing or have the
            wrong type.
          </p>
          <div className="intro-actions">
            <Link className="button button-primary" href="/contracts/new">
              New contract
            </Link>
            <Link
              className="button button-secondary"
              href="/contracts/new?example=order"
            >
              Try the order example
            </Link>
          </div>
        </section>

        <section aria-labelledby="contracts-title" className="card">
          <div className="section-heading-row">
            <h2 id="contracts-title">Contracts</h2>
            {contracts.length > 0 ? (
              <span className="chip">
                {countLabel(contracts.length, "contract")}
              </span>
            ) : null}
          </div>

          {contracts.length === 0 ? (
            <p className="section-copy">
              No contracts yet. Create one from your own JSON, or try the order
              example to see a failing and a passing check.
            </p>
          ) : (
            <ul className="contract-list">
              {contracts.map((contract) => (
                <li key={contract.id}>
                  <Link className="contract-row" href={`/contracts/${contract.id}`}>
                    <span className="contract-row-main">
                      <strong>{contract.name}</strong>
                      <span className="muted">
                        {contract.ticketReference
                          ? `${contract.ticketReference} · `
                          : ""}
                        Revision {contract.currentRevisionNumber}
                      </span>
                    </span>
                    {contract.lastRun ? (
                      <StatusBadge status={contract.lastRun.status} />
                    ) : (
                      <span className="status-badge">Not checked</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}
