import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { DELETE, GET, PUT } from "@/app/api/checks/[id]/route";
import { GET as listAll, POST } from "@/app/api/checks/route";
import { closeDatabase, getDatabase } from "@/server/db";

const example = JSON.stringify({ id: 1, email: "a@example.com" });

function send(body: unknown) {
  return new Request("http://localhost/api/checks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function at(id: string) {
  return { params: Promise.resolve({ id }) };
}

function schemaFor(emailType: string | string[], required: string[]) {
  return {
    type: "object",
    properties: { id: { type: "integer" }, email: { type: emailType } },
    required,
    additionalProperties: true,
  };
}

describe("checks API", () => {
  let directory: string;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), "api-contract-gate-api-"));
    process.env.API_CONTRACT_GATE_DB_PATH = join(directory, "api.db");
  });

  afterAll(() => {
    closeDatabase();
    delete process.env.API_CONTRACT_GATE_DB_PATH;
    rmSync(directory, { recursive: true, force: true });
  });

  async function create(overrides: Record<string, unknown> = {}) {
    const response = await POST(
      send({ name: "Users", expectedJsonText: example, ...overrides }),
    );
    expect(response.status).toBe(201);
    return response.json();
  }

  test("creates_a_check_that_can_be_read_and_listed", async () => {
    const created = await create({
      name: "  Listed  ",
      request: { method: "POST", url: " http://localhost:8080/users/1 " },
    });

    expect(created).toMatchObject({
      name: "Listed",
      request: { method: "POST", url: "http://localhost:8080/users/1" },
      current: { version: 1, expected: { id: 1, email: "a@example.com" } },
    });
    const found = await GET(new Request("http://localhost"), at(created.id));
    await expect(found.json()).resolves.toEqual(created);
    expect((await (await listAll()).json()).checks).toContainEqual({
      id: created.id,
      name: "Listed",
      method: "POST",
      targetUrl: "http://localhost:8080/users/1",
      lastRun: null,
    });
  });

  test("names_a_check_after_its_address_when_no_name_is_given", async () => {
    const named = await create({
      name: "",
      request: { url: "http://localhost:8080/users/1?full=1" },
    });
    const unnamed = await create({ name: undefined });

    expect(named.name).toBe("/users/1");
    expect(unnamed).toMatchObject({
      name: "Untitled check",
      request: { url: "" },
    });
  });

  test.each([
    ["invalid JSON", { expectedJsonText: "{" }, "INVALID_EXPECTED_JSON"],
    ["no JSON", { expectedJsonText: "  " }, "INVALID_EXPECTED_JSON"],
    [
      "nesting that is too deep",
      { expectedJsonText: "[".repeat(20_000) + "]".repeat(20_000) },
      "INVALID_EXPECTED_JSON",
    ],
    ["a long name", { name: "x".repeat(121) }, "INVALID_NAME"],
    [
      "an address without http",
      { request: { url: "localhost/x" } },
      "INVALID_TARGET_URL",
    ],
    ["an unknown method", { request: { method: "TRACE" } }, "INVALID_REQUEST"],
    [
      "a header the app sets itself",
      { request: { headers: [{ name: "Content-Length", value: "5" }] } },
      "INVALID_REQUEST",
    ],
    [
      "a JSON body that is not JSON",
      { request: { method: "POST", body: { type: "json", text: "{" } } },
      "INVALID_REQUEST",
    ],
    [
      "a pattern, which could hang the comparison",
      { schema: { type: "string", pattern: "(a+)+$" } },
      "INVALID_SCHEMA",
    ],
  ])("refuses_%s", async (_name, overrides, code) => {
    const response = await POST(
      send({ name: "Refused", expectedJsonText: example, ...overrides }),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe(code);
    expect(JSON.stringify(await (await listAll()).json())).not.toContain("Refused");
  });

  test("refuses_a_body_that_is_not_an_object_or_is_too_large", async () => {
    const oversized = send({ expectedJsonText: "x".repeat(2 * 1024 * 1024) });

    expect((await POST(send(null))).status).toBe(400);
    expect((await POST(oversized)).status).toBe(413);
  });

  test("saves_edited_rules_and_explains_rules_the_example_breaks", async () => {
    const saved = await create({
      schema: schemaFor(["string", "null"], ["id"]),
    });
    const conflicting = await POST(
      send({
        expectedJsonText: example,
        schema: schemaFor("boolean", ["id"]),
      }),
    );

    expect(saved.current.schema.required).toEqual(["id"]);
    expect(conflicting.status).toBe(400);
    expect((await conflicting.json()).error).toMatchObject({
      code: "EXAMPLE_DOES_NOT_MATCH",
      message: expect.stringContaining("The rule for email does not fit"),
    });
  });

  test("adds_a_version_only_when_the_expected_response_changes", async () => {
    const { id } = await create();
    const update = async (body: Record<string, unknown>) =>
      (await PUT(send(body), at(id))).json();

    const renamed = await update({ name: "Renamed", expectedJsonText: example });
    const changed = await update({
      name: "Renamed",
      expectedJsonText: '{"id":1}',
    });

    expect(renamed).toMatchObject({ name: "Renamed", current: { version: 1 } });
    expect(changed).toMatchObject({
      current: { version: 2, expected: { id: 1 } },
    });
  });

  test("saves_neither_request_secrets_nor_tokens_in_the_example", async () => {
    const created = await create({
      expectedJsonText: '{"data":{"auth_token":"hidden-1","user":"asha"}}',
      request: {
        method: "POST",
        url: "http://localhost:8080/login",
        auth: { type: "bearer", token: "hidden-2" },
        headers: [{ name: "Cookie", value: "hidden-3" }],
        body: { type: "json", text: '{"user":"asha","password":"hidden-4"}' },
      },
    });
    const stored = JSON.stringify([
      getDatabase().prepare("SELECT * FROM contracts").all(),
      getDatabase().prepare("SELECT * FROM contract_revisions").all(),
    ]);

    expect(stored).not.toContain("hidden");
    expect(created.request.body.text).toBe(
      '{"user":"asha","password":"<not saved>"}',
    );
    expect(created.current.expected).toEqual({
      data: { auth_token: "<not saved>", user: "asha" },
    });
  });

  test("deletes_a_check_once_and_answers_404_afterwards", async () => {
    const { id } = await create();
    const remove = () => DELETE(new Request("http://localhost"), at(id));

    expect((await remove()).status).toBe(204);
    expect((await remove()).status).toBe(404);
    expect((await GET(new Request("http://localhost"), at(id))).status).toBe(404);
    expect(
      (await PUT(send({ expectedJsonText: example }), at(id))).status,
    ).toBe(404);
  });
});
