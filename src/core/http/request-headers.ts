const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const MAX_HEADERS = 30;
const MAX_VALUE_LENGTH = 16_384;

/** Managed by the HTTP client. Setting them by hand breaks the request. */
const RESERVED = new Set([
  "connection",
  "content-length",
  "expect",
  "keep-alive",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

/** Messages name the header but never repeat its value, which may be a secret. */
export class InvalidHeaderError extends Error {}

export function checkHeaders(input: unknown): Record<string, string> {
  if (input === undefined || input === null) return {};
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new InvalidHeaderError("Headers must be an object of names and values.");
  }

  const entries = Object.entries(input);
  if (entries.length > MAX_HEADERS) {
    throw new InvalidHeaderError(`Send at most ${MAX_HEADERS} headers.`);
  }

  for (const [name, value] of entries) {
    if (!HEADER_NAME.test(name)) {
      throw new InvalidHeaderError("A header name contains invalid characters.");
    }
    if (RESERVED.has(name.toLowerCase())) {
      throw new InvalidHeaderError(`The ${name} header is set automatically.`);
    }
    if (
      typeof value !== "string" ||
      value.length > MAX_VALUE_LENGTH ||
      !/^[\t\x20-\x7e\x80-\xff]*$/.test(value)
    ) {
      throw new InvalidHeaderError(`The value of the ${name} header is not valid.`);
    }
  }

  return Object.fromEntries(entries) as Record<string, string>;
}

/** Parses "Name: value" lines, the format used by browser tools and curl. */
export function parseHeaderLines(text: string): Record<string, string> {
  const headers: [string, string][] = [];

  text.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const separator = line.indexOf(":");
    if (separator < 1) {
      throw new InvalidHeaderError(
        `Header line ${index + 1} must look like "Name: value".`,
      );
    }
    headers.push([
      line.slice(0, separator).trim(),
      line.slice(separator + 1).trim(),
    ]);
  });

  return checkHeaders(Object.fromEntries(headers));
}
