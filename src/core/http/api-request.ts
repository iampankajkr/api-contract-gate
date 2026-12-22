import { checkHeaders } from "@/core/http/request-headers";
import {
  isJson,
  isSecretHeader,
  isSecretName,
  maskSecrets,
  NOT_SAVED,
} from "@/core/http/secrets";
import { parseTargetUrl } from "@/core/http/target-url";

export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type HttpMethod = (typeof METHODS)[number];

export interface NameValue {
  name: string;
  value: string;
}

export type RequestAuth =
  | { type: "none" }
  | { type: "bearer"; token: string }
  | { type: "basic"; username: string; password: string }
  | { type: "apiKey"; name: string; value: string };

export type RequestBody =
  | { type: "none" }
  | { type: "json" | "text"; text: string }
  | { type: "form" | "multipart"; fields: NameValue[] };

/** Everything needed to call an API once. */
export interface ApiRequest {
  method: HttpMethod;
  /** Empty until the API exists or its address is known. */
  url: string;
  headers: NameValue[];
  auth: RequestAuth;
  body: RequestBody;
}

export type RequestPart = "auth" | "headers" | "body";

export const EMPTY_REQUEST: ApiRequest = {
  method: "GET",
  url: "",
  headers: [],
  auth: { type: "none" },
  body: { type: "none" },
};

export class InvalidRequestError extends Error {}

const MAX_FIELDS = 200;

export function isMethod(value: unknown): value is HttpMethod {
  return METHODS.includes(value as HttpMethod);
}

/** GET requests cannot carry a body, so one that was entered is not sent. */
export function sendsBody(request: ApiRequest): boolean {
  const { method, body } = request;
  if (method === "GET" || body.type === "none") return false;
  return "text" in body
    ? body.text.trim() !== ""
    : body.fields.some(({ name }) => name.trim());
}

function record(value: unknown, what: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new InvalidRequestError(`${what} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, what: string): string {
  if (typeof value !== "string") {
    throw new InvalidRequestError(`${what} must be text.`);
  }
  return value;
}

function nameValues(value: unknown, what: string): NameValue[] {
  if (!Array.isArray(value) || value.length > MAX_FIELDS) {
    throw new InvalidRequestError(
      `${what} must be a list of at most ${MAX_FIELDS} names and values.`,
    );
  }
  return withoutBlankRows(
    value.map((entry) => {
      const row = record(entry, `Each entry of ${what}`);
      return {
        name: text(row.name, `Each name of ${what}`),
        value: text(row.value, `Each value of ${what}`),
      };
    }),
  );
}

function withoutBlankRows(rows: NameValue[]): NameValue[] {
  return rows
    .filter(({ name, value }) => name.trim() || value.trim())
    .map(({ name, value }) => ({ name: name.trim(), value }));
}

function parseAuth(input: unknown): RequestAuth {
  const auth = record(input, "auth");
  switch (auth.type) {
    case "none":
      return { type: "none" };
    case "bearer":
      return { type: "bearer", token: text(auth.token, "auth.token").trim() };
    case "basic":
      return {
        type: "basic",
        username: text(auth.username, "auth.username"),
        password: text(auth.password, "auth.password"),
      };
    case "apiKey":
      return {
        type: "apiKey",
        name: text(auth.name, "auth.name").trim(),
        value: text(auth.value, "auth.value").trim(),
      };
    default:
      throw new InvalidRequestError(
        "auth.type must be none, bearer, basic or apiKey.",
      );
  }
}

function parseBody(input: unknown): RequestBody {
  const body = record(input, "body");
  switch (body.type) {
    case "none":
      return { type: "none" };
    case "json":
    case "text":
      return { type: body.type, text: text(body.text, "body.text") };
    case "form":
    case "multipart":
      return { type: body.type, fields: nameValues(body.fields, "body.fields") };
    default:
      throw new InvalidRequestError(
        "body.type must be none, json, text, form or multipart.",
      );
  }
}

/** Reads a request from untrusted input. Parts that are left out are empty. */
export function parseApiRequest(input: unknown): ApiRequest {
  const {
    method = EMPTY_REQUEST.method,
    url = EMPTY_REQUEST.url,
    headers = EMPTY_REQUEST.headers,
    auth = EMPTY_REQUEST.auth,
    body = EMPTY_REQUEST.body,
  } = record(input, "request");

  if (!isMethod(method)) {
    throw new InvalidRequestError(`The method must be ${METHODS.join(", ")}.`);
  }
  const request: ApiRequest = {
    method,
    url: text(url, "The address").trim(),
    headers: nameValues(headers, "headers"),
    auth: parseAuth(auth),
    body: parseBody(body),
  };

  if (request.url) parseTargetUrl(request.url);
  if (request.headers.some(({ name }) => !name)) {
    throw new InvalidRequestError("Enter a name for each header.");
  }
  if (request.auth.type === "apiKey" && !request.auth.name) {
    throw new InvalidRequestError("Enter the name of the API key header.");
  }
  if (
    request.body.type === "json" &&
    request.body.text.trim() &&
    !isJson(request.body.text)
  ) {
    throw new InvalidRequestError("The body is not valid JSON.");
  }
  // Refuses names and values that cannot be sent.
  requestHeaders(request);
  return request;
}

function base64(value: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(value)));
}

/** The headers a person chose, including the one that carries the login. */
export function requestHeaders(request: ApiRequest): Record<string, string> {
  const headers = new Map<string, [string, string]>();
  const set = (name: string, value: string) =>
    headers.set(name.toLowerCase(), [name, value.trim()]);

  for (const { name, value } of request.headers) set(name, value);

  const { auth, body } = request;
  if (auth.type === "bearer") set("Authorization", `Bearer ${auth.token}`);
  if (auth.type === "basic") {
    set("Authorization", `Basic ${base64(`${auth.username}:${auth.password}`)}`);
  }
  if (auth.type === "apiKey") set(auth.name, auth.value);

  if (sendsBody(request)) {
    const types = {
      json: "application/json",
      text: "text/plain;charset=UTF-8",
      form: "application/x-www-form-urlencoded",
    };
    if (body.type === "multipart") {
      // The HTTP client adds this header with the boundary it chose.
      headers.delete("content-type");
    } else if (body.type !== "none" && !headers.has("content-type")) {
      set("Content-Type", types[body.type]);
    }
  }
  return checkHeaders(Object.fromEntries(headers.values()));
}

export function requestBody(
  request: ApiRequest,
): string | FormData | undefined {
  const { body } = request;
  if (!sendsBody(request) || body.type === "none") return undefined;
  if ("text" in body) return body.text;

  const fields = body.fields.filter(({ name }) => name);
  if (body.type === "form") {
    return new URLSearchParams(
      fields.map(({ name, value }) => [name, value]),
    ).toString();
  }
  const form = new FormData();
  for (const { name, value } of fields) form.append(name, value);
  return form;
}

/** Copies a request for saving, with every secret left out. */
export function withoutSecrets(request: ApiRequest): ApiRequest {
  const hide = (value: string) => (value ? NOT_SAVED : "");
  const { auth, body } = request;

  let savedAuth = auth;
  if (auth.type === "bearer") savedAuth = { type: "bearer", token: hide(auth.token) };
  if (auth.type === "apiKey") savedAuth = { ...auth, value: hide(auth.value) };
  if (auth.type === "basic") {
    savedAuth = {
      type: "basic",
      // Some APIs take a key as the username and no password.
      username: auth.password ? auth.username : hide(auth.username),
      password: hide(auth.password),
    };
  }

  let savedBody = body;
  if (body.type === "json") {
    savedBody = {
      type: "json",
      text: maskSecrets(body.text, JSON.stringify(NOT_SAVED)),
    };
  }
  if ("fields" in body) {
    savedBody = {
      type: body.type,
      fields: withoutBlankRows(body.fields).map(({ name, value }) => ({
        name,
        value: isSecretName(name) ? hide(value) : value,
      })),
    };
  }

  return {
    method: request.method,
    url: request.url.trim(),
    headers: withoutBlankRows(request.headers).map(({ name, value }) => ({
      name,
      value: isSecretHeader(name) ? hide(value) : value,
    })),
    auth: savedAuth,
    body: savedBody,
  };
}

/** Finds a value that has to be entered before the request can be sent. */
export function findMissing(
  request: ApiRequest,
): { part: RequestPart; message: string } | null {
  const { auth, headers, body } = request;
  const again = "It is not saved, so enter it again.";

  if (auth.type === "bearer" && (!auth.token || auth.token === NOT_SAVED)) {
    return { part: "auth", message: "Enter the token under Authorization." };
  }
  if (
    (auth.type === "basic" && [auth.username, auth.password].includes(NOT_SAVED)) ||
    (auth.type === "apiKey" && (!auth.value || auth.value === NOT_SAVED))
  ) {
    return {
      part: "auth",
      message: `Enter the ${auth.type === "basic" ? "password" : "API key"} under Authorization.`,
    };
  }

  const header = headers.find(({ value }) => value === NOT_SAVED);
  if (header) {
    return {
      part: "headers",
      message: `The ${header.name} header has no value. ${again}`,
    };
  }

  if (sendsBody(request)) {
    const field =
      "fields" in body
        ? body.fields.find(({ value }) => value === NOT_SAVED)?.name
        : body.type === "json"
          ? new RegExp(`"([^"]*)"\\s*:\\s*"${NOT_SAVED}"`).exec(body.text)?.[1]
          : undefined;
    if (field) {
      return {
        part: "body",
        message: `The body has no value for ${field}. ${again}`,
      };
    }
  }
  return null;
}
