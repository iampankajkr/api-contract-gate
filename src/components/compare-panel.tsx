"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { callApp, messageOf } from "@/components/client-api";
import { RequestFields } from "@/components/request-fields";
import {
  recallRequest,
  rememberRequest,
  useInBrowser,
} from "@/components/request-memory";
import type { ApiRequest } from "@/core/http/api-request";
import { SAMPLE_PATH, type SampleResponse } from "@/sample/order-payloads";

const SAMPLE_OPTIONS: SampleResponse[] = ["broken", "fixed"];

function sampleResponse(url: string): SampleResponse | null {
  if (!url.includes(`${SAMPLE_PATH}?`)) return null;
  return url.endsWith("response=fixed") ? "fixed" : "broken";
}

type Source = "api" | "paste";

const SOURCES: Record<Source, string> = {
  api: "Call the API",
  paste: "Paste a response",
};

/** The path without its IDs, which tells one endpoint from another. */
function endpointOf(url: string): string | null {
  try {
    return new URL(url).pathname.replace(/[^/]*\d[^/]*/g, "*");
  } catch {
    return null;
  }
}

interface ComparePanelProps {
  checkId: string;
  isSample: boolean;
  /** The last run was refused, so the login fields open by themselves. */
  needsAccess: boolean;
  request: ApiRequest;
  startWith: Source;
}

export function ComparePanel(props: ComparePanelProps) {
  const inBrowser = useInBrowser();
  return (
    <Panel
      {...props}
      key={String(inBrowser)}
      request={
        inBrowser ? recallRequest(props.checkId, props.request) : props.request
      }
    />
  );
}

function Panel({
  checkId,
  isSample,
  needsAccess,
  request: initial,
  startWith,
}: ComparePanelProps) {
  const router = useRouter();
  const [request, setRequest] = useState(initial);
  const [source, setSource] = useState(startWith);
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [calling, setCalling] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const running = calling || refreshing;
  const endpoint = endpointOf(request.url);
  const isOtherApi =
    initial.url !== "" && endpoint !== null && endpoint !== endpointOf(initial.url);
  const sample = isSample ? sampleResponse(request.url) : null;

  async function compare(
    input: { request: ApiRequest } | { responseText: string },
  ) {
    if (running) return;
    setError(null);
    setCalling(true);
    try {
      await callApp(`/api/checks/${checkId}/run`, "POST", input);
      if ("request" in input) rememberRequest(checkId, input.request);
      startRefresh(() => {
        // Another tab may be open. The result is on the first one.
        if (window.location.search) {
          router.push(`/checks/${checkId}`, { scroll: false });
        }
        router.refresh();
      });
    } catch (runError) {
      setError(messageOf(runError));
    } finally {
      setCalling(false);
    }
  }

  return (
    <form
      aria-busy={running}
      aria-labelledby="compare-title"
      className="compare-panel"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void compare(source === "api" ? { request } : { responseText: pasted });
      }}
    >
      <div className="compare-head">
        <h2 id="compare-title">Compare with what you expect</h2>
        <div aria-label="Response to compare" className="segmented" role="group">
          {(Object.keys(SOURCES) as Source[]).map((option) => (
            <button
              aria-pressed={source === option}
              disabled={running}
              key={option}
              onClick={() => {
                setSource(option);
                setError(null);
              }}
              type="button"
            >
              {SOURCES[option]}
            </button>
          ))}
        </div>
      </div>

      {source === "paste" ? (
        <>
          <div className="field">
            <label htmlFor="pasted-response">Response to compare (JSON)</label>
            <textarea
              className="json-input pasted-input"
              id="pasted-response"
              onChange={(event) => {
                setPasted(event.target.value);
                setError(null);
              }}
              placeholder="Paste a response from Postman, a log file or the browser"
              spellCheck={false}
              value={pasted}
            />
          </div>
          <button
            className="button button-primary compare-button"
            disabled={running}
            type="submit"
          >
            {running ? "Comparing…" : "Compare"}
          </button>
        </>
      ) : (
        <RequestFields
          attention={needsAccess ? "auth" : null}
          onChange={setRequest}
          request={request}
          submit={
            <button className="button button-primary" disabled={running} type="submit">
              {running ? "Calling…" : "Call and compare"}
            </button>
          }
        />
      )}
      {source === "api" && isOtherApi ? (
        <p className="notice" role="note">
          This is a different API from the one saved with this check. Its
          response will be compared with the expected response of this check.
          For another API, <Link href="/checks/new">create a new check</Link>.
        </p>
      ) : null}
      {error ? <p className="error" role="alert">{error}</p> : null}

      {source === "api" && sample ? (
        <div className="sample-switch">
          <span>
            This is a built-in sample API. Switch its response to see what a
            failing and a passing check look like.
          </span>
          <div className="segmented" role="group" aria-label="Sample response">
            {SAMPLE_OPTIONS.map((option) => (
              <button
                aria-pressed={sample === option}
                disabled={running}
                key={option}
                onClick={() => {
                  const next = {
                    ...request,
                    url: request.url.replace(/response=\w+$/, `response=${option}`),
                  };
                  setRequest(next);
                  void compare({ request: next });
                }}
                type="button"
              >
                {option === "broken" ? "Broken" : "Fixed"}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </form>
  );
}
