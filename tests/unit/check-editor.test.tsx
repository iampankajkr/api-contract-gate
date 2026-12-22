import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { CheckEditor } from "@/components/check-editor";
import { inferSchema } from "@/core/contracts/infer-schema";
import type { Check } from "@/core/contracts/types";
import { EMPTY_REQUEST } from "@/core/http/api-request";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

const JSON_FIELD = "Expected response (JSON)";
const expected = { id: 1, email: "a@example.com" };
const check: Check = {
  id: "check-1",
  name: "Users",
  request: { ...EMPTY_REQUEST, url: "http://localhost/users/1" },
  createdAt: "2026-09-27T08:30:00.000Z",
  updatedAt: "2026-09-27T08:30:00.000Z",
  current: {
    id: "revision-1",
    version: 1,
    expected,
    schema: { ...inferSchema(expected), required: ["id"] },
    schemaHash: "a".repeat(64),
    createdAt: "2026-09-27T08:30:00.000Z",
  },
};

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

function stubFetch(...bodies: { body: unknown; status?: number }[]) {
  const fetchMock = vi.fn();
  for (const { body, status = 200 } of bodies) {
    fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
  }
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("CheckEditor", () => {
  beforeEach(() => push.mockReset());
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  test("lists_the_fields_as_soon_as_the_JSON_is_valid", () => {
    render(<CheckEditor />);
    type(JSON_FIELD, '{"id":1,');
    expect(screen.getByText(/This is not valid JSON/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    type(JSON_FIELD, '{"id":1}');
    expect(screen.getByLabelText("Type of id")).toHaveValue("integer");
    expect(screen.getByLabelText("id is required")).toBeChecked();
  });

  test("says_what_is_missing_when_saved_without_an_example", () => {
    const fetchMock = stubFetch();
    render(<CheckEditor />);
    click("Save expected response");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Say what the API should return",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("keeps_edited_rules_while_the_example_changes", () => {
    render(<CheckEditor check={check} />);
    type(JSON_FIELD, '{"id":1,');
    type(JSON_FIELD, '{"id":1,"email":"a@example.com","age":4}');

    expect(screen.getByLabelText("email is required")).not.toBeChecked();
    expect(screen.getByLabelText("age is required")).toBeChecked();
  });

  test("lets_the_example_follow_a_type_chosen_in_the_table", async () => {
    const fetchMock = stubFetch({ body: { id: "check-1" } });
    render(<CheckEditor />);
    const typed = '{"status":"success", "id":1}';
    type(JSON_FIELD, typed);

    type("Type of status", "boolean");
    expect(screen.getByLabelText(JSON_FIELD)).toHaveValue(
      '{\n  "status": true,\n  "id": 1\n}',
    );
    type("Type of status", "string");
    expect(screen.getByLabelText(JSON_FIELD)).toHaveValue(typed);

    type("Type of status", "boolean");
    click("Save expected response");
    await waitFor(() => expect(push).toHaveBeenCalled());
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(JSON.parse(sent.expectedJsonText)).toEqual({ status: true, id: 1 });
    expect(sent.schema.properties.status.type).toBe("boolean");
  });

  test("lets_the_table_follow_a_type_changed_in_the_JSON", () => {
    render(<CheckEditor />);
    type(JSON_FIELD, '{"status":"success"}');
    type("Type of status", "integer");
    type(JSON_FIELD, '{"status":true,"added":1}');

    expect(screen.getByLabelText("Type of status")).toHaveValue("boolean");
    expect(screen.getByLabelText("Type of added")).toHaveValue("integer");
  });

  test("asks_for_the_type_of_fields_that_are_null", () => {
    render(<CheckEditor />);
    type(JSON_FIELD, '{"note":null}');
    expect(screen.getByRole("note")).toHaveTextContent(
      "The value of note is null",
    );

    type("Type of note", "string");
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.getByLabelText("note can be null")).toBeChecked();
  });

  test("saves_without_calling_the_API", async () => {
    const fetchMock = stubFetch({ body: { id: "check-1" } });
    render(<CheckEditor />);
    type("API address", "http://localhost/users/1");
    type(JSON_FIELD, JSON.stringify(expected));
    fireEvent.click(screen.getByLabelText("email is required"));
    click("Save expected response");

    await waitFor(() => expect(push).toHaveBeenCalledWith("/checks/check-1"));
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/checks",
    ]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      request: { method: "GET", url: "http://localhost/users/1" },
      schema: { required: ["id"] },
    });
  });

  test("shows_why_a_request_failed_and_fills_in_the_answer_that_worked", async () => {
    stubFetch(
      {
        body: {
          ok: false,
          httpStatus: 404,
          durationMs: 5,
          detail: "Nothing at this address for GET.",
          responseText: '{"message":"no route"}',
        },
      },
      {
        body: {
          ok: true,
          httpStatus: 200,
          durationMs: 5,
          detail: null,
          response: { id: 7, token: "live-value" },
        },
      },
    );
    render(<CheckEditor />);
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    type("API address", "http://localhost/login");

    click("Send");
    expect(await screen.findByText("404")).toBeInTheDocument();
    expect(screen.getByText("Nothing at this address for GET.")).toBeVisible();
    expect(screen.getByText('"no route"')).toBeInTheDocument();
    expect(screen.getByLabelText(JSON_FIELD)).toHaveValue("");

    type("Method", "POST");
    expect(screen.queryByText("404")).not.toBeInTheDocument();
    click("Send");
    expect(await screen.findByText("200")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(
      "This is what the API returns today",
    );
    expect(screen.getByLabelText(JSON_FIELD)).toHaveValue(
      '{\n  "id": 7,\n  "token": "<not saved>"\n}',
    );

    expect(screen.queryByText(/^API returned/)).not.toBeInTheDocument();
    type("Type of id", "string");
    expect(screen.getByText("API returned integer")).toBeInTheDocument();
  });

  test("asks_before_an_answer_replaces_what_was_typed", async () => {
    stubFetch({
      body: { ok: true, httpStatus: 200, durationMs: 5, detail: null, response: { id: 7 } },
    });
    render(<CheckEditor check={check} />);
    click("Send");

    const use = await screen.findByRole("button", {
      name: "Replace the expected response with this",
    });
    expect(screen.getByLabelText(JSON_FIELD)).toHaveValue(
      JSON.stringify(expected, null, 2),
    );
    fireEvent.click(use);
    expect(screen.getByLabelText(JSON_FIELD)).toHaveValue('{\n  "id": 7\n}');
  });

  test("imports_a_cURL_command_that_is_pasted_as_the_address", async () => {
    const fetchMock = stubFetch({ body: { id: "check-1" } });
    render(<CheckEditor />);
    fireEvent.paste(screen.getByLabelText("API address"), {
      clipboardData: {
        getData: () =>
          `curl http://localhost/login -H 'X-Device: web' --json '{"password":"p1"}'`,
      },
    });

    expect(screen.getByLabelText("Method")).toHaveValue("POST");
    expect(screen.getByLabelText("API address")).toHaveValue(
      "http://localhost/login",
    );
    expect(screen.getByLabelText("JSON to send")).toHaveValue(
      '{\n  "password": "p1"\n}',
    );

    type(JSON_FIELD, "{}");
    click("Save expected response");
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).request).toMatchObject({
      method: "POST",
      headers: [{ name: "X-Device", value: "web" }],
    });
  });

  test("explains_a_cURL_command_that_cannot_be_read", () => {
    render(<CheckEditor />);
    click("Import cURL");
    type("cURL command", "curl 'http://localhost/login");
    click("Import");

    expect(screen.getByRole("alert")).toHaveTextContent("quote");
    expect(screen.getByLabelText("API address")).toHaveValue("");
  });

  test("asks_for_secrets_that_were_not_saved", () => {
    render(
      <CheckEditor
        check={{
          ...check,
          request: {
            ...check.request,
            auth: { type: "bearer", token: "<not saved>" },
          },
        }}
      />,
    );

    expect(screen.getByLabelText("Token")).toHaveValue("");
    expect(screen.getByLabelText("Token")).toHaveAttribute(
      "placeholder",
      "Not saved. Enter it again.",
    );
  });
});
