"use client";

import { type ClipboardEvent, type ReactNode, useState } from "react";

import { messageOf } from "@/components/client-api";
import { CurlImportPanel } from "@/components/curl-import";
import { DownloadIcon } from "@/components/icons";
import { NameValueRows, secretProps } from "@/components/name-value-rows";
import {
  findMissing,
  isMethod,
  METHODS,
  sendsBody,
  type ApiRequest,
  type RequestAuth,
  type RequestBody,
  type RequestPart,
} from "@/core/http/api-request";
import { isCurl, parseCurl, type CurlImport } from "@/core/http/parse-curl";
import { isJson } from "@/core/http/secrets";

const PARTS: Record<RequestPart, string> = {
  auth: "Authorization",
  headers: "Headers",
  body: "Body",
};

const AUTH_CHOICES: Record<RequestAuth["type"], { label: string; empty: RequestAuth }> = {
  none: { label: "None", empty: { type: "none" } },
  bearer: { label: "Bearer token", empty: { type: "bearer", token: "" } },
  basic: {
    label: "Username and password (Basic)",
    empty: { type: "basic", username: "", password: "" },
  },
  apiKey: {
    label: "API key in a header",
    empty: { type: "apiKey", name: "X-API-Key", value: "" },
  },
};

const BODY_CHOICES: Record<RequestBody["type"], string> = {
  none: "None",
  json: "JSON",
  form: "Form (URL encoded)",
  multipart: "Form data (multipart)",
  text: "Text",
};

/** Keeps what was typed when the new type can hold it. */
function changeBodyType(body: RequestBody, type: RequestBody["type"]): RequestBody {
  if (type === "none") return { type };
  if (type === "json" || type === "text") {
    return { type, text: "text" in body ? body.text : "" };
  }
  return { type, fields: "fields" in body ? body.fields : [] };
}

function summary(request: ApiRequest, part: RequestPart): string {
  if (part === "auth") {
    return { none: "", bearer: "Bearer", basic: "Basic", apiKey: "API key" }[
      request.auth.type
    ];
  }
  if (part === "headers") {
    return String(request.headers.filter(({ name }) => name.trim()).length || "");
  }
  return sendsBody(request) ? BODY_CHOICES[request.body.type].split(" ")[0] : "";
}

function AuthPanel({
  auth,
  onChange,
}: {
  auth: RequestAuth;
  onChange: (auth: RequestAuth) => void;
}) {
  return (
    <>
      <div className="field field-short">
        <label htmlFor="auth-type">Type</label>
        <select
          id="auth-type"
          onChange={(event) =>
            onChange(AUTH_CHOICES[event.target.value as RequestAuth["type"]].empty)
          }
          value={auth.type}
        >
          {Object.entries(AUTH_CHOICES).map(([type, { label }]) => (
            <option key={type} value={type}>{label}</option>
          ))}
        </select>
      </div>
      {auth.type === "bearer" ? (
        <div className="field">
          <label htmlFor="auth-token">Token</label>
          <input
            autoComplete="off"
            className="mono"
            id="auth-token"
            onChange={(event) => onChange({ ...auth, token: event.target.value })}
            spellCheck={false}
            {...secretProps(auth.token, "Paste the token, without the word Bearer")}
          />
        </div>
      ) : null}
      {auth.type === "basic" ? (
        <div className="field-pair">
          <div className="field">
            <label htmlFor="auth-username">Username</label>
            <input
              autoComplete="off"
              id="auth-username"
              onChange={(event) => onChange({ ...auth, username: event.target.value })}
              spellCheck={false}
              {...secretProps(auth.username)}
            />
          </div>
          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              autoComplete="new-password"
              id="auth-password"
              onChange={(event) => onChange({ ...auth, password: event.target.value })}
              type="password"
              {...secretProps(auth.password)}
            />
          </div>
        </div>
      ) : null}
      {auth.type === "apiKey" ? (
        <div className="field-pair">
          <div className="field">
            <label htmlFor="auth-key-name">Header name</label>
            <input
              autoComplete="off"
              id="auth-key-name"
              onChange={(event) => onChange({ ...auth, name: event.target.value })}
              spellCheck={false}
              value={auth.name}
            />
          </div>
          <div className="field">
            <label htmlFor="auth-key-value">API key</label>
            <input
              autoComplete="off"
              className="mono"
              id="auth-key-value"
              onChange={(event) => onChange({ ...auth, value: event.target.value })}
              spellCheck={false}
              {...secretProps(auth.value)}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}

function BodyPanel({
  onChange,
  request,
}: {
  onChange: (body: RequestBody) => void;
  request: ApiRequest;
}) {
  const { body, method } = request;
  if (method === "GET") {
    return (
      <p className="hint">
        GET requests have no body. Choose another method, such as POST, to add
        one.
      </p>
    );
  }

  return (
    <>
      <div className="field field-short">
        <label htmlFor="body-type">Type</label>
        <select
          id="body-type"
          onChange={(event) =>
            onChange(changeBodyType(body, event.target.value as RequestBody["type"]))
          }
          value={body.type}
        >
          {Object.entries(BODY_CHOICES).map(([type, label]) => (
            <option key={type} value={type}>{label}</option>
          ))}
        </select>
      </div>
      {"text" in body ? (
        <div className="field">
          <label htmlFor="body-text">
            {body.type === "json" ? "JSON to send" : "Text to send"}
          </label>
          <textarea
            className="json-input body-input"
            id="body-text"
            onChange={(event) => onChange({ ...body, text: event.target.value })}
            placeholder={body.type === "json" ? '{\n  "email": "asha@example.com",\n  "password": "…"\n}' : undefined}
            spellCheck={false}
            value={body.text}
          />
          {body.type === "json" && body.text.trim() && !isJson(body.text) ? (
            <span className="hint">This is not valid JSON yet.</span>
          ) : null}
          {body.type === "text" ? (
            <span className="hint">
              This text is saved as it is, including any password in it.
            </span>
          ) : null}
        </div>
      ) : null}
      {"fields" in body ? (
        <NameValueRows
          label="Field"
          namePlaceholder="email"
          onChange={(fields) => onChange({ ...body, fields })}
          rows={body.fields}
          valuePlaceholder="asha@example.com"
        />
      ) : null}
    </>
  );
}

/** The request as API tools show it: method, address, login, headers, body. */
export function RequestFields({
  attention = null,
  onChange,
  request,
  submit,
}: {
  /** The part to open until someone chooses another. */
  attention?: RequestPart | null;
  onChange: (request: ApiRequest) => void;
  request: ApiRequest;
  submit: ReactNode;
}) {
  const [chosen, setChosen] = useState<RequestPart | "curl" | "closed" | null>(null);
  const [imported, setImported] = useState<CurlImport | null>(null);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const open = chosen ?? findMissing(request)?.part ?? attention ?? "closed";

  function change(part: Partial<ApiRequest>) {
    onChange({ ...request, ...part });
  }

  function applyImport(result: CurlImport) {
    onChange(result.request);
    setImported(result);
    setPasteError(null);
    setChosen(
      sendsBody(result.request)
        ? "body"
        : result.request.auth.type === "none"
          ? "closed"
          : "auth",
    );
  }

  function pasteAddress(event: ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData("text");
    if (!isCurl(text)) return;
    event.preventDefault();
    try {
      applyImport(parseCurl(text));
    } catch (error) {
      setPasteError(messageOf(error));
    }
  }

  return (
    <div className="request-fields">
      <div className="address-row">
        <select
          aria-label="Method"
          className={`method method-${request.method.toLowerCase()}`}
          onChange={(event) => {
            const method = event.target.value;
            if (!isMethod(method)) return;
            const wantsBody = method !== "GET" && method !== "DELETE";
            change({
              method,
              ...(wantsBody && request.body.type === "none"
                ? { body: { type: "json", text: "" } }
                : {}),
            });
            if (wantsBody) setChosen("body");
          }}
          value={request.method}
        >
          {METHODS.map((method) => (
            <option key={method}>{method}</option>
          ))}
        </select>
        <input
          aria-label="API address"
          autoComplete="off"
          className="mono address-input"
          onChange={(event) => {
            setPasteError(null);
            change({ url: event.target.value });
          }}
          onPaste={pasteAddress}
          placeholder="Enter an address, or paste a cURL command"
          spellCheck={false}
          value={request.url}
        />
        {submit}
      </div>

      <div className="request-parts">
        {(Object.keys(PARTS) as RequestPart[]).map((part) => {
          const detail = summary(request, part);
          return (
            <button
              aria-expanded={open === part}
              key={part}
              onClick={() => setChosen(open === part ? "closed" : part)}
              type="button"
            >
              {PARTS[part]}
              {detail ? <span className="part-detail">{detail}</span> : null}
            </button>
          );
        })}
        <button
          aria-expanded={open === "curl"}
          className="import-toggle"
          onClick={() => setChosen(open === "curl" ? "closed" : "curl")}
          type="button"
        >
          <DownloadIcon /> Import cURL
        </button>
      </div>

      {open === "curl" ? (
        <CurlImportPanel onCancel={() => setChosen("closed")} onImport={applyImport} />
      ) : null}
      {pasteError ? <p className="error" role="alert">{pasteError}</p> : null}
      {imported && imported.notes.length > 0 ? (
        <ul className="notice import-notes">
          {imported.notes.map((note) => <li key={note}>{note}</li>)}
        </ul>
      ) : null}

      {open === "auth" || open === "headers" || open === "body" ? (
        <div aria-label={PARTS[open]} className="request-panel" role="region">
          {open === "auth" ? (
            <AuthPanel auth={request.auth} onChange={(auth) => change({ auth })} />
          ) : null}
          {open === "headers" ? (
            <NameValueRows
              label="Header"
              namePlaceholder="X-Client-Version"
              onChange={(headers) => change({ headers })}
              rows={request.headers}
              valuePlaceholder="1.0"
            />
          ) : null}
          {open === "body" ? (
            <BodyPanel onChange={(body) => change({ body })} request={request} />
          ) : null}
          <p className="hint">
            Passwords, tokens and keys are not saved. They stay in this browser
            tab until you close it.
          </p>
        </div>
      ) : null}

      {request.method !== "GET" ? (
        <p className="hint">
          {request.method} requests can change data. This one is sent for real
          each time.
        </p>
      ) : null}
    </div>
  );
}
