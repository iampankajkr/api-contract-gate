import { JsonView } from "@/components/json-view";
import type { JsonValue } from "@/core/contracts/types";
import { isJson } from "@/core/http/secrets";
import { jsonLines } from "@/core/json/json-lines";

/** What the app returns after it sent a request once. */
export interface SentResponse {
  ok: boolean;
  httpStatus: number | null;
  durationMs: number;
  detail: string | null;
  /** Only when the answer can be compared. */
  response?: JsonValue;
  responseText?: string | null;
}

export function SentResponseView({ sent }: { sent: SentResponse }) {
  const { detail, durationMs, httpStatus, ok, responseText } = sent;
  const body = ok
    ? sent.response!
    : responseText && isJson(responseText)
      ? (JSON.parse(responseText) as JsonValue)
      : undefined;

  return (
    <section aria-label="Response" className="sent-response">
      <p className="sent-status" role="status">
        <span className={`result-label tone-${ok ? "pass" : "fail"}`}>
          {httpStatus ?? "No answer"}
        </span>
        <span className="hint">{durationMs.toLocaleString("en")} ms</span>
      </p>
      {detail ? <p>{detail}</p> : null}
      {body !== undefined ? (
        <details open={!ok}>
          <summary>What the API sent</summary>
          <JsonView label="What the API sent" {...jsonLines(body, { limit: 1_500 })} />
        </details>
      ) : responseText ? (
        <details open>
          <summary>What the API sent</summary>
          <pre className="json-view" tabIndex={0}>{responseText}</pre>
        </details>
      ) : null}
    </section>
  );
}
