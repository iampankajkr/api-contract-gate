"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { parseHeaderLines } from "@/core/http/request-headers";

type SampleMode = "broken" | "corrected";

interface ValidationRunnerProps {
  contractId: string;
  lastTargetUrl?: string;
  /** Only the order example matches the built-in sample API. */
  showSamples: boolean;
}

export function ValidationRunner({
  contractId,
  lastTargetUrl = "",
  showSamples,
}: ValidationRunnerProps) {
  const router = useRouter();
  const [targetUrl, setTargetUrl] = useState(lastTargetUrl);
  const [headerText, setHeaderText] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(target: { sampleMode: SampleMode } | { targetUrl: string }) {
    if (running) return;
    setError(null);

    try {
      const headers = "targetUrl" in target ? parseHeaderLines(headerText) : {};
      setRunning(true);
      const response = await fetch(`/api/contracts/${contractId}/validate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...target, headers }),
      });
      const body = (await response.json()) as {
        reportUrl?: string;
        error?: { message?: string };
      };
      if (!response.ok || !body.reportUrl) {
        throw new Error(body.error?.message ?? "The check did not finish.");
      }

      router.push(body.reportUrl);
      router.refresh();
    } catch (runError) {
      setError(
        runError instanceof TypeError
          ? "The app did not answer. Check that it is still running."
          : runError instanceof Error
            ? runError.message
            : "The check did not finish.",
      );
      setRunning(false);
    }
  }

  return (
    <section aria-labelledby="runner-title" className="card">
      <h2 id="runner-title">Check an endpoint</h2>
      <p className="section-copy">
        Sends one GET request from this machine, so localhost and private
        addresses work.
      </p>

      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void run({ targetUrl });
        }}
      >
        <div className="field-group">
          <label className="field-label" htmlFor="target-url">URL</label>
          <input
            autoComplete="off"
            id="target-url"
            onChange={(event) => setTargetUrl(event.target.value)}
            placeholder="http://localhost:8080/orders/1001"
            required
            spellCheck={false}
            value={targetUrl}
          />
        </div>

        <details className="header-details">
          <summary>Request headers</summary>
          <div className="field-group">
            <label className="field-label" htmlFor="request-headers">
              One header per line
            </label>
            <textarea
              autoComplete="off"
              className="header-editor"
              id="request-headers"
              onChange={(event) => setHeaderText(event.target.value)}
              placeholder="Authorization: Bearer …"
              spellCheck={false}
              value={headerText}
            />
            <span className="field-help">
              Values are used for this check and never saved. The report lists
              header names only.
            </span>
          </div>
        </details>

        {error ? <div className="error-banner" role="alert">{error}</div> : null}

        <button
          className="button button-primary run-button"
          disabled={running}
          type="submit"
        >
          {running ? "Checking…" : "Run check"}
        </button>
      </form>

      {showSamples ? (
        <div className="samples">
          <p className="field-label">Or try the built-in sample API</p>
          <div className="sample-buttons">
            <button
              className="button button-secondary"
              disabled={running}
              onClick={() => void run({ sampleMode: "broken" })}
              type="button"
            >
              Run broken sample
            </button>
            <button
              className="button button-secondary"
              disabled={running}
              onClick={() => void run({ sampleMode: "corrected" })}
              type="button"
            >
              Run corrected sample
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
