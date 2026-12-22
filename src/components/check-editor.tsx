"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useRef, useState } from "react";

import { callApp, messageOf } from "@/components/client-api";
import { RequestFields } from "@/components/request-fields";
import {
  recallRequest,
  rememberRequest,
  useInBrowser,
} from "@/components/request-memory";
import { RulesTable } from "@/components/rules-table";
import { SentResponseView, type SentResponse } from "@/components/sent-response";
import { defaultCheckName } from "@/core/contracts/check-name";
import { inferSchema } from "@/core/contracts/infer-schema";
import { fitExample } from "@/core/contracts/fit-example";
import { parseJsonText } from "@/core/contracts/parse-contract";
import { carryRules, listFields } from "@/core/contracts/schema-fields";
import type { Check, JsonSchema } from "@/core/contracts/types";
import { EMPTY_REQUEST, type ApiRequest } from "@/core/http/api-request";
import { maskSecrets, NOT_SAVED } from "@/core/http/secrets";

type Busy = "sending" | "saving" | null;

/** Creates a check, or edits the one it is given. */
export function CheckEditor({ check }: { check?: Check }) {
  const inBrowser = useInBrowser();
  const saved = check?.request ?? EMPTY_REQUEST;
  return (
    <Editor
      check={check}
      initialRequest={check && inBrowser ? recallRequest(check.id, saved) : saved}
      key={String(inBrowser)}
    />
  );
}

function Editor({
  check,
  initialRequest,
}: {
  check?: Check;
  initialRequest: ApiRequest;
}) {
  const router = useRouter();
  const [request, setRequest] = useState(initialRequest);
  const [sent, setSent] = useState<SentResponse | null>(null);
  const [sendProblem, setSendProblem] = useState<string | null>(null);
  const [name, setName] = useState(check?.name ?? "");
  const [jsonText, setJsonText] = useState(
    check ? JSON.stringify(check.current.expected, null, 2) : "",
  );
  // What was typed or loaded, before the table changed any of it. Choosing the
  // old type again brings the old value back.
  const source = useRef(jsonText);
  // The text that came from the API, to tell it from what someone typed.
  const [filledText, setFilledText] = useState<string | null>(null);
  const [schema, setSchema] = useState<JsonSchema | null>(
    check?.current.schema ?? null,
  );
  // Survives text that is briefly invalid while someone is typing.
  const lastRules = useRef<JsonSchema | null>(check?.current.schema ?? null);
  const [jsonProblem, setJsonProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);

  const hasAddress = request.url.trim() !== "";
  const sentText =
    sent?.response === undefined
      ? null
      : maskSecrets(JSON.stringify(sent.response, null, 2));
  const receivedSchema = useMemo(
    () => (sent?.response === undefined ? undefined : inferSchema(sent.response)),
    [sent],
  );
  const undecided = schema
    ? listFields(schema).filter(
        ({ types, acceptsAnything }) => types.length === 0 && !acceptsAnything,
      )
    : [];

  function updateRules(next: JsonSchema) {
    lastRules.current = next;
    setSchema(next);
    setError(null);
  }

  /** The table decides, so the example follows a type that was chosen there. */
  function changeRules(next: JsonSchema) {
    updateRules(next);
    const example = parseJsonText(source.current);
    if (!example.ok) return;
    const fitted = fitExample(example.value, next);
    setJsonText(
      fitted === example.value ? source.current : JSON.stringify(fitted, null, 2),
    );
  }

  /** The example decides, except for choices it cannot show, like Required. */
  function updateJson(text: string) {
    source.current = text;
    setJsonText(text);
    setError(null);
    if (!text.trim()) {
      setSchema(null);
      setJsonProblem(null);
      return;
    }
    const example = parseJsonText(text);
    if (!example.ok) {
      setSchema(null);
      setJsonProblem(example.message);
      return;
    }
    const inferred = inferSchema(example.value);
    setJsonProblem(null);
    updateRules(
      lastRules.current ? carryRules(lastRules.current, inferred) : inferred,
    );
  }

  function fillIn(text: string) {
    setFilledText(text);
    updateJson(text);
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy("sending");
    setSendProblem(null);
    setSent(null);
    try {
      const result = await callApp<SentResponse>("/api/send", "POST", { request });
      setSent(result);
      // Never replaces something that was typed.
      if (
        result.response !== undefined &&
        (!jsonText.trim() || jsonText === filledText)
      ) {
        fillIn(maskSecrets(JSON.stringify(result.response, null, 2)));
      }
    } catch (sendError) {
      setSendProblem(messageOf(sendError));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (busy) return;
    setError(null);
    if (!schema) {
      setError(
        jsonProblem ??
          "Say what the API should return: choose Send above, or paste a response.",
      );
      return;
    }

    setBusy("saving");
    try {
      const { id } = await callApp<{ id: string }>(
        check ? `/api/checks/${check.id}` : "/api/checks",
        check ? "PUT" : "POST",
        { name, request, expectedJsonText: jsonText, schema },
      );
      rememberRequest(id, request);
      router.push(`/checks/${id}`);
      router.refresh();
    } catch (saveError) {
      setError(messageOf(saveError));
      setBusy(null);
    }
  }

  return (
    <div className="editor">
      <form className="editor-section" onSubmit={send}>
        <div>
          <h2>1. Get the current response</h2>
          <p className="hint">
            Enter the request or paste a cURL command, then choose Send. Already
            have a response? Skip this step and paste it below.
          </p>
        </div>
        <RequestFields
          onChange={(next) => {
            // An answer to another address or method would be misleading.
            if (next.url !== request.url || next.method !== request.method) {
              setSent(null);
            }
            setRequest(next);
            setError(null);
            setSendProblem(null);
          }}
          request={request}
          submit={
            <button
              className="button button-primary"
              disabled={!hasAddress || busy !== null}
              type="submit"
            >
              {busy === "sending" ? "Sending…" : "Send"}
            </button>
          }
        />
        {sendProblem ? <p className="error" role="alert">{sendProblem}</p> : null}
        {sent ? <SentResponseView sent={sent} /> : null}
        {sentText !== null && sentText !== jsonText ? (
          <button
            className="button use-response"
            onClick={() => fillIn(sentText)}
            type="button"
          >
            Replace the expected response with this
          </button>
        ) : null}
      </form>

      <form
        className="editor-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <section className="editor-section">
          <div>
            <h2>2. Edit it until it is what you expect</h2>
            <p className="hint">
              Change a type in the table, or edit the JSON to add, rename or
              remove fields. Each follows the other. Only names and types are
              compared, so the values are just an example.
            </p>
          </div>

          {filledText !== null && filledText === jsonText ? (
            <p className="notice" role="note">
              This is what the API returns today. If that is not right, change
              it before you save.
              {jsonText.includes(NOT_SAVED)
                ? ` Passwords and tokens are shown as ${NOT_SAVED}.`
                : ""}
            </p>
          ) : null}

          <div className="expected-grid">
            <div className="field">
              <label htmlFor="expected-json">Expected response (JSON)</label>
              <textarea
                aria-describedby={jsonProblem ? "json-problem" : undefined}
                aria-invalid={jsonProblem !== null}
                className="json-input"
                id="expected-json"
                onChange={(event) => updateJson(event.target.value)}
                placeholder={'{\n  "orderId": "ORD-1001",\n  "total": 129.97\n}'}
                spellCheck={false}
                value={jsonText}
              />
            </div>

            <div className="field">
              <span className="field-title">What will be checked</span>
              {schema ? (
                <>
                  {undecided.length > 0 ? (
                    <p className="notice" role="note">
                      The value of{" "}
                      {undecided.map(({ label }) => label).join(", ")} is null.
                      Choose a type, or only null will pass.
                    </p>
                  ) : null}
                  <RulesTable
                    onChange={changeRules}
                    received={receivedSchema}
                    schema={schema}
                  />
                  <p className="hint">
                    Untick Required for fields the API may leave out. Choose
                    number instead of integer if a value can have decimals.
                  </p>
                </>
              ) : (
                <div className="placeholder" id="json-problem">
                  {jsonProblem ??
                    "Choose Send above to fill this in, or paste the response you expect."}
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="editor-section next-step">
          <h2>3. Compare</h2>
          <p className="hint">
            Next, on the page of this check, you can compare any response with
            what you saved. Call the API again, or paste a response.
          </p>
        </section>

        <div className="editor-actions">
          {error ? <p className="error" role="alert">{error}</p> : null}
          <div className="name-field">
            <label htmlFor="check-name">Name</label>
            <input
              id="check-name"
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              placeholder={hasAddress ? defaultCheckName(request.url) : "Order details"}
              value={name}
            />
          </div>
          <div className="button-row">
            <button
              className="button button-primary"
              disabled={busy !== null}
              type="submit"
            >
              {busy === "saving"
                ? "Saving…"
                : check
                  ? "Save changes"
                  : "Save expected response"}
            </button>
            <Link className="button" href={check ? `/checks/${check.id}` : "/"}>
              Cancel
            </Link>
          </div>
        </div>
      </form>
    </div>
  );
}
