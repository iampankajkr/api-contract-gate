// @vitest-environment node
import { execFile, execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { inferSchema } from "@/core/contracts/infer-schema";

const example = {
  id: 1,
  customer: { email: "asha@example.com" },
  items: [{ price: 9.5 }],
};
const broken = {
  id: "1",
  customer: {},
  items: [{ price: "9" }, { price: "8" }],
};
const SECRET = "s3cret-value";

/** Runs the built file in its own process, the way a CI job does. */
describe("command line", () => {
  let folder: string;
  let server: Server;
  let baseUrl: string;
  let calls = 0;

  function file(name: string, content: unknown): string {
    const target = path.join(folder, name);
    writeFileSync(
      target,
      typeof content === "string" ? content : JSON.stringify(content),
    );
    return target;
  }

  function cli(...args: string[]) {
    return new Promise<{ code: unknown; stdout: string; stderr: string }>(
      (resolve) => {
        execFile(
          process.execPath,
          ["dist/cli.js", ...args],
          (error, stdout, stderr) =>
            resolve({ code: error ? error.code : 0, stdout, stderr }),
        );
      },
    );
  }

  beforeAll(async () => {
    execSync("pnpm build:cli", { stdio: "pipe" });
    folder = mkdtempSync(path.join(tmpdir(), "api-contract-gate-cli-"));
    server = createServer((request, response) => {
      calls += 1;
      switch (request.url) {
        case "/private":
          response.statusCode =
            request.headers.authorization === `Bearer ${SECRET}` ? 200 : 401;
          response.end(JSON.stringify(example));
          return;
        case "/broken":
          response.end(JSON.stringify(broken));
          return;
        case "/html":
          response.end(`<p>${SECRET}</p>`);
          return;
        case "/large":
          response.end(`"${"a".repeat(2 * 1024 * 1024)}"`);
          return;
        case "/redirect":
          response.writeHead(302, {
            location: `https://asha:${SECRET}@example.test/done#token=${SECRET}`,
          });
          response.end();
          return;
        default:
          response.statusCode = 503;
          response.end(SECRET);
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No port");
    baseUrl = `http://127.0.0.1:${address.port}`;
  }, 60_000);

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    rmSync(folder, { recursive: true, force: true });
  });

  test("exits_with_0_when_the_response_matches", async () => {
    const result = await cli(
      file("example.json", example),
      "--url",
      `${baseUrl}/private`,
      "--header",
      `Authorization: Bearer ${SECRET}`,
    );

    expect(result).toEqual({
      code: 0,
      stdout: "The response matches\n",
      stderr: "",
    });
  });

  test("exits_with_1_and_lists_the_problems", async () => {
    const result = await cli(
      file("example.json", example),
      "--url",
      `${baseUrl}/broken`,
    );

    expect(result.code).toBe(1);
    expect(result.stderr).toBe("");
    expect(result.stdout.split("\n")).toEqual([
      "4 problems in the response",
      "  id is a string. Expected an integer.",
      "  customer.email is missing. Expected a string.",
      "  items[].price is a string in 2 places. Expected a number.",
      "",
    ]);
  });

  test.each([
    [`/missing?key=${SECRET}`, "status 503"],
    ["/private", "refused access"],
    ["/html", "did not return JSON"],
    ["/large", "larger than 2 MB"],
    ["/redirect", "redirect to https://example.test/done."],
  ])("exits_with_2_when_a_call_fails_%#", async (target, reason) => {
    const result = await cli(
      file("example.json", example),
      "--url",
      `${baseUrl}${target}`,
    );

    expect(result).toMatchObject({ code: 2, stdout: "" });
    expect(result.stderr).toContain(reason);
    expect(result.stderr).not.toContain(SECRET);
  });

  test("compares_a_saved_response_with_a_JSON_Schema", async () => {
    const schema = inferSchema(example);
    schema.required = ["id"];
    const contract = file("schema.json", schema);

    const matching = await cli(contract, "--response", file("a.json", { id: 2 }));
    const failing = await cli(contract, "--response", file("b.json", {}));

    expect(matching.code).toBe(0);
    expect(failing.code).toBe(1);
    expect(failing.stdout).toContain("id is missing. Expected an integer.");
  });

  test("says_how_many_problems_are_left_out", async () => {
    const result = await cli(
      file("list.json", [1]),
      "--response",
      file("long.json", Array(1_500).fill("x")),
    );

    expect(result.code).toBe(1);
    expect(result.stdout).toContain("Showing the first 100 of 1,500 problems.");
  });

  test("refuses_input_it_cannot_use_without_repeating_secrets", async () => {
    const contract = file("example.json", example);
    const draft = "https://json-schema.org/draft/2020-12/schema";
    const url = `${baseUrl}/private`;
    const callsBefore = calls;

    const cases: [string[], string][] = [
      [[], "one contract file"],
      [[contract], "either --url or --response"],
      [[contract, "--url", url, "--response", contract], "either --url or"],
      [[contract, "--response", contract, "-H", "A: b"], "only used with --url"],
      [[contract, "--url", ""], "full address"],
      [[contract, "--url", `http://asha:${SECRET}@localhost`], "Authorization header"],
      [[contract, "--url", url, "-H", SECRET], "'Name: value'"],
      [[contract, "--url", url, "-H", "Authorization:", "Bearer", SECRET], "quotes"],
      [[contract, "--url", url, "-H", `X-Key: ${SECRET}€`], "X-Key header is not valid"],
      [[path.join(folder, "absent.json"), "--url", url], "cannot be read (ENOENT)"],
      [[contract, "--response", file("bad.json", SECRET)], "not valid JSON"],
      [[contract, "--response", file("big.json", "1".repeat(2 * 1024 * 1024 + 1))], "larger than 2 MB"],
      [[file("ref.json", { $schema: draft, $ref: "#" }), "--url", url], "unsupported keyword: $ref"],
      [
        [file("strict.json", { $schema: draft, type: "object", required: ["id"] }), "--url", url],
        'required property "id" is not defined',
      ],
    ];
    for (const [args, reason] of cases) {
      const result = await cli(...args);
      expect(result, reason).toMatchObject({ code: 2, stdout: "" });
      expect(result.stderr).toContain(reason);
      expect(result.stderr).not.toContain(SECRET);
    }
    expect(calls).toBe(callsBefore);
  });
});
