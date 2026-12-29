import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { parseArgs } from "node:util";

import { inferSchema } from "@/core/contracts/infer-schema";
import {
  parseContractSchema,
  parseJsonText,
} from "@/core/contracts/parse-contract";
import type { JsonSchema } from "@/core/contracts/types";
import {
  InvalidRequestError,
  parseApiRequest,
  type ApiRequest,
  type NameValue,
} from "@/core/http/api-request";
import { BodyTooLargeError, readLimitedText } from "@/core/http/read-limited";
import { InvalidHeaderError } from "@/core/http/request-headers";
import { isJson } from "@/core/http/secrets";
import { InvalidTargetUrlError, parseTargetUrl } from "@/core/http/target-url";
import {
  describeProblem,
  groupProblems,
  resultTitle,
} from "@/core/validation/describe-result";
import {
  compareResponse,
  MAX_RESPONSE_BYTES,
  runValidation,
  type RunOutcome,
} from "@/core/validation/run-validation";
import { validateResponse } from "@/core/validation/validate-response";

export const EXIT = { matches: 0, problems: 1, failed: 2 } as const;

const USAGE = `Check that an API returns what you expect.

Usage:
  node dist/cli.js <contract> --url <address> [--header <header>]...
  node dist/cli.js <contract> --response <file>

<contract> is a JSON file with the response you expect. A file with "$schema"
at the top is read as a JSON Schema, and any other file as an example.

Options:
  -u, --url <address>    Send a GET request and compare the response
  -H, --header <header>  Add a header, written as 'Name: value'. Repeatable
  -r, --response <file>  Compare a saved response instead of calling the API
  -h, --help             Show this help

Exit codes:
  0  The response matches
  1  The response has problems
  2  The call failed, or the input cannot be used`;

interface Output {
  out: (text: string) => void;
  err: (text: string) => void;
}

/** A reason to stop that the person can fix. */
class InputError extends Error {}

function readOptions(args: string[]) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        url: { type: "string", short: "u" },
        header: { type: "string", short: "H", multiple: true, default: [] },
        response: { type: "string", short: "r" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    throw new InputError(error instanceof Error ? error.message : "Invalid options.");
  }
}

async function readJsonFile(path: string): Promise<string> {
  let text: string;
  try {
    const stream = Readable.toWeb(createReadStream(path));
    text = await readLimitedText(
      new Response(stream as ReadableStream),
      MAX_RESPONSE_BYTES,
    );
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      throw new InputError(
        `${path} is larger than ${MAX_RESPONSE_BYTES / 1024 / 1024} MB.`,
      );
    }
    const code = (error as NodeJS.ErrnoException).code;
    throw new InputError(`${path} cannot be read${code ? ` (${code})` : ""}.`);
  }
  // The reason JSON.parse gives quotes the text, which can hold a secret.
  if (!isJson(text)) throw new InputError(`${path} is not valid JSON.`);
  return text;
}

function parseValue(path: string, text: string) {
  const parsed = parseJsonText(text);
  if (!parsed.ok) throw new InputError(`${path}: ${parsed.message}`);
  return parsed.value;
}

async function readContract(path: string): Promise<JsonSchema> {
  const text = await readJsonFile(path);
  const content: unknown = JSON.parse(text);
  const isSchema =
    content !== null &&
    typeof content === "object" &&
    Object.hasOwn(content, "$schema");
  if (!isSchema) return inferSchema(parseValue(path, text));

  const schema = parseContractSchema(content);
  if (!schema.ok) throw new InputError(`${path}: ${schema.message}.`);
  try {
    // The validator refuses some schemas, such as one that requires a field it
    // does not describe. Finding out here avoids calling the API for nothing.
    validateResponse(schema.value, null);
  } catch (error) {
    throw new InputError(
      `${path}: ${error instanceof Error ? error.message : "The schema is not valid."}`,
    );
  }
  return schema.value;
}

function parseHeader(header: string): NameValue {
  const colon = header.indexOf(":");
  if (colon < 1) throw new InputError("Write each header as 'Name: value'.");
  return { name: header.slice(0, colon), value: header.slice(colon + 1) };
}

function readRequest(url: string, headers: string[]): ApiRequest {
  if (URL.canParse(url)) {
    const { username, password } = new URL(url);
    if (username || password) {
      throw new InputError(
        "Remove the username and password from the address, and send an Authorization header.",
      );
    }
  }
  try {
    parseTargetUrl(url);
    return parseApiRequest({ url, headers: headers.map(parseHeader) });
  } catch (error) {
    if (
      error instanceof InvalidTargetUrlError ||
      error instanceof InvalidRequestError ||
      error instanceof InvalidHeaderError
    ) {
      throw new InputError(error.message);
    }
    throw error;
  }
}

function report(outcome: RunOutcome, { out, err }: Output): number {
  const title = resultTitle(outcome);
  if (outcome.status === "passed") {
    out(title);
    return EXIT.matches;
  }
  if (outcome.status !== "contract_failed") {
    const refused = outcome.httpStatus === 401 || outcome.httpStatus === 403;
    err(title);
    // The usual text points to parts of the app's form.
    err(
      refused
        ? "The API refused access. Check the headers that carry the login."
        : (outcome.detail ?? ""),
    );
    return EXIT.failed;
  }

  out(title);
  for (const group of groupProblems(outcome.mismatches)) {
    const { problem, fix } = describeProblem(group);
    out(`  ${group.field || "The response"} ${problem}. ${fix}.`);
  }
  const shown = outcome.mismatches.length;
  if (outcome.mismatchCount > shown) {
    out(
      `Showing the first ${shown} of ${outcome.mismatchCount.toLocaleString("en")} problems.`,
    );
  }
  return EXIT.problems;
}

/** Runs the command and returns its exit code. */
export async function run(args: string[], output: Output): Promise<number> {
  try {
    const { values, positionals } = readOptions(args);
    if (values.help) {
      output.out(USAGE);
      return EXIT.matches;
    }

    const { url, header: headers, response } = values;
    if (positionals.length !== 1) {
      throw new InputError(
        "Give one contract file, and put quotes around each header. See --help.",
      );
    }
    if ((url === undefined) === (response === undefined)) {
      throw new InputError("Give either --url or --response. See --help.");
    }
    if (response !== undefined && headers.length > 0) {
      throw new InputError("--header is only used with --url.");
    }

    const [contractPath] = positionals;
    if (url !== undefined) {
      const request = readRequest(url, headers);
      const schema = await readContract(contractPath);
      return report(await runValidation({ schema, request }), output);
    }

    const schema = await readContract(contractPath);
    const text = await readJsonFile(response!);
    const body = parseValue(response!, text);
    return report(compareResponse(schema, body, text), output);
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    output.err(error.message);
    return EXIT.failed;
  }
}
