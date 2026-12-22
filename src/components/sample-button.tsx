"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { callApp, messageOf } from "@/components/client-api";

/** Opens the sample with a failing result, which shows what the app is for. */
export function SampleButton({ primary = false }: { primary?: boolean }) {
  const router = useRouter();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    setOpening(true);
    setError(null);
    try {
      const { id, targetUrl } = await callApp<{ id: string; targetUrl: string }>(
        "/api/sample-check",
        "POST",
      );
      await callApp(`/api/checks/${id}/run`, "POST", { request: { url: targetUrl } });
      router.push(`/checks/${id}`);
      router.refresh();
    } catch (openError) {
      setError(messageOf(openError));
      setOpening(false);
    }
  }

  return (
    <>
      <button
        className={`button ${primary ? "button-primary" : ""}`}
        disabled={opening}
        onClick={() => void open()}
        type="button"
      >
        {opening ? "Opening…" : "Try it with a sample"}
      </button>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </>
  );
}
