"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

import { JsonInput } from "@/components/json-input";
import { SchemaPreview } from "@/components/schema-preview";
import { inferSchema } from "@/core/contracts/infer-schema";
import type { JsonSchema, JsonValue } from "@/core/contracts/types";
import { expectedOrder } from "@/sample/order-payloads";

const SEEDED_EXPECTED_JSON = JSON.stringify(expectedOrder, null, 2);

export default function NewContractPage() {
  const router = useRouter();
  const [name, setName] = useState("Order Details API");
  const [ticketReference, setTicketReference] = useState("DEMO-101");
  const [expectedJsonText, setExpectedJsonText] = useState(
    SEEDED_EXPECTED_JSON,
  );
  const [schema, setSchema] = useState<JsonSchema | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function previewContract() {
    if (!expectedJsonText.trim()) {
      setSchema(null);
      setError("Expected JSON cannot be empty");
      return;
    }

    try {
      const expected = JSON.parse(expectedJsonText) as JsonValue;
      setSchema(inferSchema(expected));
      setError(null);
    } catch {
      setSchema(null);
      setError("Expected JSON must be valid JSON");
    }
  }

  async function saveContract(event: FormEvent) {
    event.preventDefault();
    if (!schema || saving) return;

    setSaving(true);
    setError(null);

    try {
      const response = await fetch("/api/contracts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, ticketReference, expectedJsonText }),
      });
      const body = (await response.json()) as {
        id?: string;
        error?: { message?: string };
      };

      if (!response.ok || !body.id) {
        throw new Error(body.error?.message ?? "Could not save the contract");
      }

      router.push(`/contracts/${body.id}`);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Could not save the contract",
      );
      setSaving(false);
    }
  }

  return (
    <main className="app-shell">
      <nav className="topbar">
        <Link className="brand" href="/">
          <span className="brand-mark">AC</span>
          <span>API Contract Gate</span>
        </Link>
        <span className="local-pill">Local workspace</span>
      </nav>

      <div className="page-grid form-page-grid">
        <aside className="context-rail">
          <Link className="back-link" href="/">
            ← All contracts
          </Link>
          <p className="eyebrow">New contract</p>
          <h1>Define the response before the backend ships it.</h1>
          <p>
            Start from a realistic JSON example. API Contract Gate turns it
            into an executable, revisioned agreement.
          </p>
          <ol className="step-list">
            <li className="active"><span>1</span>Describe the contract</li>
            <li className={schema ? "active" : ""}><span>2</span>Review the schema</li>
            <li><span>3</span>Run validation</li>
          </ol>
        </aside>

        <form className="contract-form" onSubmit={saveContract}>
          <section className="form-card">
            <div className="section-heading-row">
              <div>
                <p className="eyebrow">Contract details</p>
                <h2>What should the API return?</h2>
              </div>
              <span className="required-note">All local</span>
            </div>

            <div className="field-row">
              <label className="field-group">
                <span className="field-label">Contract name</span>
                <input
                  aria-label="Contract name"
                  onChange={(event) => setName(event.target.value)}
                  required
                  value={name}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Ticket reference</span>
                <input
                  aria-label="Ticket reference"
                  onChange={(event) => setTicketReference(event.target.value)}
                  placeholder="Optional · e.g. API-142"
                  value={ticketReference}
                />
              </label>
            </div>

            <JsonInput
              onChange={(value) => {
                setExpectedJsonText(value);
                setSchema(null);
                setError(null);
              }}
              value={expectedJsonText}
            />

            {error ? <div className="error-banner" role="alert">{error}</div> : null}

            <div className="form-actions">
              <button className="button button-secondary" onClick={previewContract} type="button">
                Preview Contract
              </button>
              <span className="action-hint">No data leaves this machine.</span>
            </div>
          </section>

          {schema ? (
            <>
              <SchemaPreview schema={schema} />
              <div className="save-bar">
                <div>
                  <strong>Ready to create revision 1</strong>
                  <span>You can validate the sample API next.</span>
                </div>
                <button className="button button-primary" disabled={saving} type="submit">
                  {saving ? "Saving…" : "Save Revision 1"}
                </button>
              </div>
            </>
          ) : null}
        </form>
      </div>
    </main>
  );
}
