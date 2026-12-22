"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function DeleteContract({ contractId }: { contractId: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      const response = await fetch(`/api/contracts/${contractId}`, {
        method: "DELETE",
      });
      // A contract already removed in another tab needs no further action.
      if (!response.ok && response.status !== 404) throw new Error();
      router.push("/");
      router.refresh();
    } catch {
      setError("The contract was not deleted. Try again.");
      setDeleting(false);
    }
  }

  if (!confirming) {
    return (
      <button
        className="button button-quiet"
        onClick={() => setConfirming(true)}
        type="button"
      >
        Delete
      </button>
    );
  }

  return (
    <div className="confirm-delete" role="group" aria-label="Confirm deletion">
      <span>Delete this contract and all its reports?</span>
      <button
        className="button button-danger"
        disabled={deleting}
        onClick={() => void remove()}
        type="button"
      >
        {deleting ? "Deleting…" : "Delete contract"}
      </button>
      <button
        autoFocus
        className="button button-quiet"
        disabled={deleting}
        onClick={() => setConfirming(false)}
        type="button"
      >
        Keep it
      </button>
      {error ? <span role="alert">{error}</span> : null}
    </div>
  );
}
