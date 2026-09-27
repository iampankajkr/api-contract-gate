"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

function sampleUrl(mode: "broken" | "corrected"): string {
  const origin = typeof window === "undefined" ? "http://localhost:3000" : window.location.origin;
  return `${origin}/api/sample/orders/ORD-1001?mode=${mode}`;
}

export function ValidationRunner({ contractId }: { contractId: string }) {
  const router = useRouter();
  const [targetUrl, setTargetUrl] = useState("http://localhost:3000/api/sample/orders/ORD-1001?mode=broken");
  const [sampleMode, setSampleMode] = useState<"broken" | "corrected" | null>("broken");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(event: FormEvent) {
    event.preventDefault();
    if (running) return;

    setRunning(true);
    setError(null);

    try {
      const response = await fetch(`/api/contracts/${contractId}/validate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetUrl, sampleMode }),
      });
      const body = (await response.json()) as {
        reportUrl?: string;
        error?: { message?: string };
      };

      if (!response.ok || !body.reportUrl) {
        throw new Error(body.error?.message ?? "Validation could not be completed");
      }

      router.push(body.reportUrl);
    } catch (runError) {
      setError(
        runError instanceof Error
          ? runError.message
          : "Validation could not be completed",
      );
      setRunning(false);
    }
  }

  return (
    <form className="runner-card" onSubmit={run}>
      <div className="section-heading-row">
        <div>
          <p className="eyebrow">Run the gate</p>
          <h2>Validate an endpoint</h2>
        </div>
        <span className="runner-state">Ready</span>
      </div>
      <p className="section-copy">
        The request runs once from this local service. No retries, uploaded screenshots,
        or manually edited proof.
      </p>

      <div className="sample-buttons">
        <button
          className="sample-button sample-broken"
          onClick={() => {
            setTargetUrl(sampleUrl("broken"));
            setSampleMode("broken");
          }}
          type="button"
        >
          <span>Broken sample</span>
          <small>3 expected mismatches</small>
        </button>
        <button
          className="sample-button sample-corrected"
          onClick={() => {
            setTargetUrl(sampleUrl("corrected"));
            setSampleMode("corrected");
          }}
          type="button"
        >
          <span>Corrected sample</span>
          <small>Expected to pass</small>
        </button>
      </div>

      <label className="field-group">
        <span className="field-label">Target URL</span>
        <input
          aria-label="Target URL"
          onChange={(event) => {
            setTargetUrl(event.target.value);
            setSampleMode(null);
          }}
          required
          value={targetUrl}
        />
      </label>

      {error ? <div className="error-banner" role="alert">{error}</div> : null}

      <button className="button button-primary run-button" disabled={running} type="submit">
        {running ? "Running validation…" : "Run Validation"}
      </button>
    </form>
  );
}
