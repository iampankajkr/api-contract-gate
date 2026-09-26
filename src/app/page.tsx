import Link from "next/link";

import { listContracts } from "@/server/repositories/contracts";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const contracts = listContracts();

  return (
    <main className="app-shell">
      <nav className="topbar">
        <div className="brand">
          <span className="brand-mark">AC</span>
          <span>API Contract Gate</span>
        </div>
        <span className="local-pill">Local workspace</span>
      </nav>

      <div className="home-content">
        <section className="hero-panel">
          <div>
            <p className="eyebrow">Executable API acceptance</p>
            <h1>Frontend expectations.<br />Backend proof.</h1>
            <p className="hero-copy">
              Turn an expected JSON response into a versioned contract, run it
              against a real endpoint, and keep a reproducible validation report.
            </p>
            <div className="hero-actions">
              <Link className="button button-primary" href="/contracts/new">
                Create a contract
              </Link>
              <span>Standalone today · Jira-ready later</span>
            </div>
          </div>
          <div className="signal-card" aria-label="Product workflow">
            <div className="signal-step"><span>01</span><strong>Expected JSON</strong><small>Frontend-owned shape</small></div>
            <div className="signal-line" />
            <div className="signal-step"><span>02</span><strong>Contract test</strong><small>Machine-verified</small></div>
            <div className="signal-line" />
            <div className="signal-step signal-success"><span>03</span><strong>Ready for frontend</strong><small>Trusted evidence</small></div>
          </div>
        </section>

        <section className="contracts-section">
          <div className="section-heading-row">
            <div>
              <p className="eyebrow">Workspace</p>
              <h2>API contracts</h2>
            </div>
            <span className="contract-count">{contracts.length} total</span>
          </div>

          {contracts.length === 0 ? (
            <div className="empty-state">
              <span className="empty-icon">{`{ }`}</span>
              <h3>No contracts yet</h3>
              <p>Create the seeded Order Details contract to run the full broken-to-passing demo.</p>
              <Link className="text-link" href="/contracts/new">Create your first contract →</Link>
            </div>
          ) : (
            <div className="contract-list">
              {contracts.map((contract) => (
                <Link className="contract-row" href={`/contracts/${contract.id}`} key={contract.id}>
                  <div className="contract-monogram">{contract.name.slice(0, 2).toUpperCase()}</div>
                  <div className="contract-row-main">
                    <strong>{contract.name}</strong>
                    <span>{contract.ticketReference ?? "No ticket reference"}</span>
                  </div>
                  <span className="revision-chip">Revision {contract.currentRevisionNumber}</span>
                  <code>{contract.currentSchemaHash.slice(0, 10)}…</code>
                  <span aria-hidden="true">→</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
