import {
  EMPTY_REQUEST,
  isMethod,
  METHODS,
  type ApiRequest,
  type NameValue,
  type RequestAuth,
  type RequestBody,
} from "@/core/http/api-request";
import { isJson } from "@/core/http/secrets";

export class InvalidCurlError extends Error {}

export interface CurlImport {
  request: ApiRequest;
  /** What was left out or still needs attention. */
  notes: string[];
}

const LONG_NAMES: Record<string, string> = {
  X: "request", H: "header", d: "data", F: "form", u: "user", b: "cookie",
  A: "user-agent", e: "referer", G: "get", I: "head", k: "insecure",
  T: "upload-file", o: "output", m: "max-time", w: "write-out", x: "proxy",
  c: "cookie-jar", r: "range", E: "cert", K: "config", C: "continue-at",
  U: "proxy-user", D: "dump-header", z: "time-cond",
};

const WITH_VALUE = new Set([
  "request", "header", "data", "data-raw", "data-ascii", "data-binary",
  "data-urlencode", "json", "form", "form-string", "user", "oauth2-bearer",
  "cookie", "user-agent", "referer", "url", "upload-file",
  // Not used, but their values must not be read as the address.
  "output", "max-time", "connect-timeout", "write-out", "proxy", "proxy-user",
  "noproxy", "cookie-jar", "range", "cert", "cert-type", "key", "key-type",
  "pass", "cacert", "capath", "ciphers", "tls-max", "config", "continue-at",
  "dump-header", "time-cond", "retry", "retry-delay", "retry-max-time",
  "resolve", "interface", "limit-rate", "max-redirs", "unix-socket",
]);

/** Set by the HTTP client, or only meaningful inside a browser. */
const LEFT_OUT_HEADER =
  /^(:.*|sec-.*|accept-encoding|connection|content-length|dnt|host|keep-alive|priority|te|transfer-encoding|upgrade|upgrade-insecure-requests)$/i;

export function isCurl(text: string): boolean {
  return /^\s*(\$\s+)?curl(\.exe)?\s/i.test(text);
}

const ESCAPES: Record<string, string> = {
  n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", a: "\x07", e: "\x1b", "0": "\0",
};

/** Splits a command the way a shell does. */
function splitCommand(text: string): string[] {
  const words: string[] = [];
  let word: string | null = null;
  let at = 0;

  const readQuoted = (quote: string, escapes: "none" | "double" | "ansi") => {
    let value = "";
    for (at += 1; at < text.length; at += 1) {
      const char = text[at];
      if (char === quote) return value;
      if (char !== "\\" || escapes === "none") {
        value += char;
        continue;
      }
      const next = text[at + 1] ?? "";
      if (escapes === "double") {
        if (next === "\n") at += 1;
        else if ('"\\$`'.includes(next)) value += text[(at += 1)];
        else value += char;
        continue;
      }
      const code = /^(?:x([\da-f]{1,2})|u([\da-f]{1,4})|U([\da-f]{1,8}))/i.exec(
        text.slice(at + 1, at + 10),
      );
      if (code) {
        value += String.fromCodePoint(parseInt(code[1] ?? code[2] ?? code[3], 16));
        at += code[0].length;
      } else {
        value += ESCAPES[next] ?? next;
        at += 1;
      }
    }
    throw new InvalidCurlError(
      "A quote in the command is not closed. Copy the whole command.",
    );
  };

  for (; at < text.length; at += 1) {
    const char = text[at];
    if (/\s/.test(char)) {
      if (word !== null) words.push(word);
      word = null;
    } else if (char === "\\") {
      if (text[at + 1] === "\n") at += 1;
      else word = (word ?? "") + (text[(at += 1)] ?? "");
    } else if (char === "'") {
      word = (word ?? "") + readQuoted("'", "none");
    } else if (char === '"') {
      word = (word ?? "") + readQuoted('"', "double");
    } else if (char === "$" && text[at + 1] === "'") {
      at += 1;
      word = (word ?? "") + readQuoted("'", "ansi");
    } else {
      word = (word ?? "") + char;
    }
  }
  if (word !== null) words.push(word);

  // Anything after the command, such as "| jq", is not part of the request.
  const end = words.findIndex((item) => /^(\||&&?|;|>>?|\|\|)$/.test(item));
  return end === -1 ? words : words.slice(0, end);
}

function normalize(text: string): string {
  let command = text.trim().replace(/^\$\s+/, "").replace(/\r\n/g, "\n");
  // Windows Command Prompt escapes with ^ instead of \.
  if (/\^\n|\^"/.test(command)) {
    command = command.replace(/\^\n/g, " ").replace(/\^([\s\S])/g, "$1");
  }
  // Chat and document tools turn straight quotes into curly ones.
  if (!/["']/.test(command)) {
    command = command.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  }
  return command;
}

function readOptions(words: string[]) {
  const options: { name: string; value: string }[] = [];
  let url = "";

  for (let index = 1; index < words.length; index += 1) {
    const word = words[index];
    const nextValue = (name: string) => {
      const value = words[(index += 1)];
      if (value === undefined) {
        throw new InvalidCurlError(
          `The command ends after ${name}. Copy the whole command.`,
        );
      }
      return value;
    };

    if (word.startsWith("--") && word.length > 2) {
      const [name, inline] = word.slice(2).split(/=(.*)/s);
      const value = WITH_VALUE.has(name) ? (inline ?? nextValue(word)) : "";
      if (name === "url") url ||= value;
      else options.push({ name, value });
    } else if (/^-[A-Za-z#:0-9]/.test(word)) {
      // Short options can be joined, as in -sSXPOST.
      for (let at = 1; at < word.length; at += 1) {
        const name = LONG_NAMES[word[at]] ?? word[at];
        if (WITH_VALUE.has(name)) {
          options.push({ name, value: word.slice(at + 1) || nextValue(word) });
          break;
        }
        options.push({ name, value: "" });
      }
    } else {
      url ||= word;
    }
  }
  return { options, url };
}

function splitPair(text: string, separator: string): [string, string] {
  const at = text.indexOf(separator);
  return at === -1 ? [text, ""] : [text.slice(0, at), text.slice(at + 1)];
}

function readBasic(encoded: string): RequestAuth | null {
  try {
    const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    const [username, password] = splitPair(new TextDecoder().decode(bytes), ":");
    return { type: "basic", username, password };
  } catch {
    return null;
  }
}

/** Reads a request from a cURL command copied from a browser or API tool. */
export function parseCurl(text: string): CurlImport {
  const command = normalize(text);
  if (!isCurl(`${command} `)) {
    throw new InvalidCurlError("This is not a cURL command. It should start with curl.");
  }
  const { options, url: rawUrl } = readOptions(splitCommand(command));

  const notes: string[] = [];
  let method = "";
  let auth: RequestAuth = { type: "none" };
  let useQuery = false;
  const headers: NameValue[] = [];
  const data: string[] = [];
  const formFields: NameValue[] = [];
  let hasForm = false;

  for (const { name, value } of options) {
    switch (name) {
      case "request":
        method = value.toUpperCase();
        break;
      case "head":
        method = "HEAD";
        break;
      case "get":
        useQuery = true;
        break;
      case "header": {
        const [header, content] = splitPair(value, ":");
        if (!LEFT_OUT_HEADER.test(header.trim()) && content.trim()) {
          headers.push({ name: header.trim(), value: content.trim() });
        }
        break;
      }
      case "user-agent":
        headers.push({ name: "User-Agent", value });
        break;
      case "referer":
        headers.push({ name: "Referer", value });
        break;
      case "cookie":
        if (value.includes("=")) headers.push({ name: "Cookie", value });
        else notes.push("The cookies are read from a file, so they were left out.");
        break;
      case "user": {
        const [username, password] = splitPair(value, ":");
        auth = { type: "basic", username, password };
        break;
      }
      case "oauth2-bearer":
        auth = { type: "bearer", token: value };
        break;
      case "json":
        data.push(value);
        headers.push({ name: "Content-Type", value: "application/json" });
        break;
      case "data":
      case "data-ascii":
      case "data-binary":
        if (value.startsWith("@")) {
          throw new InvalidCurlError(
            `The body is in the file ${value.slice(1)}. Import the command without it, then paste the body.`,
          );
        }
        data.push(value);
        break;
      case "data-raw":
        data.push(value);
        break;
      case "data-urlencode": {
        const [field, content] = value.includes("=")
          ? splitPair(value, "=")
          : ["", value];
        data.push(`${field ? `${field}=` : ""}${encodeURIComponent(content)}`);
        break;
      }
      case "form":
      case "form-string": {
        hasForm = true;
        const [field, content] = splitPair(value, "=");
        if (name === "form" && /^[@<]/.test(content)) {
          notes.push(`The file for ${field} was left out. Files are not supported.`);
          break;
        }
        const quoted = /^"((?:[^"\\]|\\.)*)"/.exec(content);
        formFields.push({
          name: field,
          value:
            name === "form" && quoted
              ? quoted[1].replace(/\\(.)/g, "$1")
              : content,
        });
        break;
      }
      case "upload-file":
        throw new InvalidCurlError("Commands that upload a file are not supported.");
      case "insecure":
        notes.push("The command skips certificate checks (-k). This app always checks them.");
        break;
    }
  }

  let url = rawUrl;
  if (!url) throw new InvalidCurlError("The command has no address.");
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(url) && !url.startsWith("{{")) {
    url = `http://${url}`;
  }
  if (useQuery && data.length > 0) {
    url += (url.includes("?") ? "&" : "?") + data.join("&");
    data.length = 0;
  }
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password) {
      auth = {
        type: "basic",
        username: decodeURIComponent(parsed.username),
        password: decodeURIComponent(parsed.password),
      };
      parsed.username = "";
      parsed.password = "";
      url = parsed.href;
    }
  } catch {
    // An address that is not valid yet can be corrected after the import.
  }

  method ||= data.length > 0 || hasForm ? "POST" : "GET";
  if (!isMethod(method)) {
    throw new InvalidCurlError(
      `${method} requests are not supported. Use ${METHODS.join(", ")}.`,
    );
  }

  const contentType =
    headers.find(({ name }) => /^content-type$/i.test(name))?.value ?? "";
  const body = readBody(data.join("&"), contentType, hasForm ? formFields : null);
  const isDefaultType =
    body.type === "multipart" ||
    (body.type === "json" &&
      /^(application\/json(;\s*charset=utf-8)?)?$/i.test(contentType)) ||
    (body.type === "form" &&
      /^application\/x-www-form-urlencoded(;\s*charset=utf-8)?$/i.test(contentType));

  const authorization = headers.find(({ name }) => /^authorization$/i.test(name));
  if (authorization && auth.type === "none") {
    const [scheme, credentials] = splitPair(authorization.value, " ");
    if (/^bearer$/i.test(scheme)) auth = { type: "bearer", token: credentials.trim() };
    if (/^basic$/i.test(scheme)) auth = readBasic(credentials.trim()) ?? auth;
  }

  const variables = new Set(command.match(/\{\{[\w .$-]+\}\}/g));
  if (variables.size > 0) {
    notes.push(`Replace ${[...variables].join(", ")} with the real value.`);
  }
  if (method === "GET" && body.type !== "none") {
    notes.push("GET requests cannot have a body here, so it will not be sent.");
  }

  return {
    request: {
      ...EMPTY_REQUEST,
      method,
      url,
      headers: headers.filter(
        ({ name }) =>
          !(isDefaultType && /^content-type$/i.test(name)) &&
          !(auth.type !== "none" && /^authorization$/i.test(name)),
      ),
      auth,
      body,
    },
    notes,
  };
}

function readBody(
  data: string,
  contentType: string,
  formFields: NameValue[] | null,
): RequestBody {
  if (formFields) return { type: "multipart", fields: formFields };
  if (!data) return { type: "none" };
  if (/^\s*[[{]/.test(data) && isJson(data)) {
    const value: unknown = JSON.parse(data);
    // Lay out compact JSON, unless that would change a very long number.
    const isCompact = JSON.stringify(value) === data.trim();
    return {
      type: "json",
      text: isCompact ? JSON.stringify(value, null, 2) : data,
    };
  }
  if (/json/i.test(contentType)) return { type: "json", text: data };
  if (
    (!contentType || /x-www-form-urlencoded/i.test(contentType)) &&
    /^[^=&\s]+=/.test(data)
  ) {
    return {
      type: "form",
      fields: [...new URLSearchParams(data)].map(([name, value]) => ({ name, value })),
    };
  }
  return { type: "text", text: data };
}
