"use client";

import { useState } from "react";

import { messageOf } from "@/components/client-api";
import { parseCurl, type CurlImport } from "@/core/http/parse-curl";

export function CurlImportPanel({
  onCancel,
  onImport,
}: {
  onCancel: () => void;
  onImport: (result: CurlImport) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  function read() {
    try {
      onImport(parseCurl(text));
    } catch (importError) {
      setError(messageOf(importError));
    }
  }

  return (
    <div className="request-panel">
      <div className="field">
        <label htmlFor="curl-command">cURL command</label>
        <textarea
          aria-describedby="curl-help"
          autoFocus
          className="json-input curl-input"
          id="curl-command"
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          placeholder={"curl 'https://api.example.com/login' \\\n  -H 'Content-Type: application/json' \\\n  --data '{\"email\":\"…\"}'"}
          spellCheck={false}
          value={text}
        />
        <span className="hint" id="curl-help">
          In Chrome: open DevTools, choose Network, right-click the request,
          then Copy and Copy as cURL. In Postman: choose Code, then cURL.
        </span>
      </div>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="button-row">
        <button className="button button-primary" onClick={read} type="button">
          Import
        </button>
        <button className="button" onClick={onCancel} type="button">
          Cancel
        </button>
      </div>
    </div>
  );
}
