"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { callApp, messageOf } from "@/components/client-api";
import { forgetRequest } from "@/components/request-memory";

export function DeleteCheck({ checkId }: { checkId: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await callApp(`/api/checks/${checkId}`, "DELETE");
      forgetRequest(checkId);
      router.push("/");
      router.refresh();
    } catch (deleteError) {
      setError(messageOf(deleteError));
      setDeleting(false);
    }
  }

  return (
    <section className="delete-check">
      <div>
        <h2>Delete this check</h2>
        <p className="hint">Its results are deleted too. This cannot be undone.</p>
        {error ? <p className="error" role="alert">{error}</p> : null}
      </div>
      {confirming ? (
        <div className="button-row">
          <button
            autoFocus
            className="button"
            disabled={deleting}
            onClick={() => setConfirming(false)}
            type="button"
          >
            Keep it
          </button>
          <button
            className="button button-danger"
            disabled={deleting}
            onClick={() => void remove()}
            type="button"
          >
            {deleting ? "Deleting…" : "Yes, delete"}
          </button>
        </div>
      ) : (
        <button className="button" onClick={() => setConfirming(true)} type="button">
          Delete
        </button>
      )}
    </section>
  );
}
