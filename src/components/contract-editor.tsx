"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { FieldRules } from "@/components/field-rules";
import { JsonInput } from "@/components/json-input";
import { inferSchema } from "@/core/contracts/infer-schema";
import { parseExpectedJson } from "@/core/contracts/parse-contract";
import { carryRules } from "@/core/contracts/schema-fields";
import type { JsonSchema } from "@/core/contracts/types";

interface ContractEditorProps {
  initialName?: string;
  initialReference?: string;
  initialJson?: string;
  /** Set when editing an existing contract, which saves a new revision. */
  revisionOf?: { contractId: string; nextRevision: number; schema: JsonSchema };
}

export function ContractEditor({
  initialName = "",
  initialReference = "",
  initialJson = "",
  revisionOf,
}: ContractEditorProps) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [ticketReference, setTicketReference] = useState(initialReference);
  const [jsonText, setJsonText] = useState(initialJson);
  const [schema, setSchema] = useState<JsonSchema | null>(
    revisionOf?.schema ?? null,
  );
  const lastRules = useRef<JsonSchema | null>(revisionOf?.schema ?? null);
  const rulesRef = useRef<HTMLDivElement>(null);
  const [reviews, setReviews] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // The rules appear below the example, often outside the visible page.
  useEffect(() => {
    if (reviews === 0) return;
    rulesRef.current?.focus({ preventScroll: true });
    rulesRef.current?.scrollIntoView?.({ block: "start" });
  }, [reviews]);

  function updateRules(next: JsonSchema) {
    lastRules.current = next;
    setSchema(next);
    setError(null);
  }

  function reviewFields() {
    const example = parseExpectedJson(jsonText);
    if (!example.ok) {
      setSchema(null);
      setError(example.message);
      return;
    }
    const inferred = inferSchema(example.value);
    updateRules(
      lastRules.current ? carryRules(lastRules.current, inferred) : inferred,
    );
    setReviews((count) => count + 1);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!schema) {
      reviewFields();
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const response = await fetch(
        revisionOf
          ? `/api/contracts/${revisionOf.contractId}/revisions`
          : "/api/contracts",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            expectedJsonText: jsonText,
            schema,
            ...(revisionOf ? {} : { name, ticketReference }),
          }),
        },
      );
      const body = (await response.json()) as {
        id?: string;
        error?: { message?: string };
      };
      if (!response.ok || !body.id) {
        throw new Error(body.error?.message ?? "The contract was not saved.");
      }

      router.push(`/contracts/${revisionOf?.contractId ?? body.id}`);
      router.refresh();
    } catch (saveError) {
      setError(
        saveError instanceof TypeError
          ? "The app did not answer. Check that it is still running."
          : saveError instanceof Error
            ? saveError.message
            : "The contract was not saved.",
      );
      setSaving(false);
    }
  }

  return (
    <form className="contract-form" onSubmit={save}>
      <section className="card">
        {revisionOf ? null : (
          <div className="field-row">
            <div className="field-group">
              <label className="field-label" htmlFor="contract-name">
                Contract name
              </label>
              <input
                id="contract-name"
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
                placeholder="Order details"
                required
                value={name}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="ticket-reference">
                Ticket reference <span className="muted">(optional)</span>
              </label>
              <input
                id="ticket-reference"
                maxLength={60}
                onChange={(event) => setTicketReference(event.target.value)}
                placeholder="API-142"
                value={ticketReference}
              />
            </div>
          </div>
        )}

        <JsonInput
          onChange={(value) => {
            setJsonText(value);
            setSchema(null);
            setError(null);
          }}
          value={jsonText}
        />

        {!schema ? (
          <div className="form-actions">
            <button
              className="button button-primary"
              onClick={reviewFields}
              type="button"
            >
              Review fields
            </button>
          </div>
        ) : null}
        {error && !schema ? (
          <div className="error-banner" role="alert">{error}</div>
        ) : null}
      </section>

      {schema ? (
        <>
          <div className="rules-anchor" ref={rulesRef} tabIndex={-1}>
            <FieldRules onChange={updateRules} schema={schema} />
          </div>
          {error ? (
            <div className="error-banner" role="alert">{error}</div>
          ) : null}
          <div className="form-actions">
            <button
              className="button button-primary"
              disabled={saving}
              type="submit"
            >
              {saving
                ? "Saving…"
                : revisionOf
                  ? `Save revision ${revisionOf.nextRevision}`
                  : "Save contract"}
            </button>
            <span className="muted">Saved only on this machine.</span>
          </div>
        </>
      ) : null}
    </form>
  );
}
