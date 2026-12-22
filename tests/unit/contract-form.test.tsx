import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ContractEditor } from "@/components/contract-editor";
import { inferSchema } from "@/core/contracts/infer-schema";

const push = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

describe("contract editor", () => {
  beforeEach(() => push.mockReset());
  afterEach(() => vi.unstubAllGlobals());

  test("starts_empty_and_asks_for_an_example", () => {
    render(<ContractEditor />);
    expect(screen.getByLabelText("Example response")).toHaveValue("");

    click("Review fields");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Paste an example response first.",
    );
  });

  test("keeps_invalid_JSON_visible_with_the_reason", () => {
    render(<ContractEditor />);
    type("Example response", "{");
    click("Review fields");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "The example is not valid JSON.",
    );
    expect(screen.getByLabelText("Example response")).toHaveValue("{");
  });

  test("warns_about_fields_that_are_null_in_the_example", () => {
    render(<ContractEditor initialJson='{"note":null}' />);
    click("Review fields");

    expect(screen.getByRole("note")).toHaveTextContent("null for note");
    fireEvent.change(screen.getByLabelText("Type of note"), {
      target: { value: "string" },
    });
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.getByLabelText("note can be null")).toBeChecked();
  });

  test("saves_the_edited_rules_and_opens_the_contract", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ id: "contract-1" }, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ContractEditor initialJson='{"id":1,"email":"a@example.com"}' />);
    type("Contract name", "Users");
    click("Review fields");
    fireEvent.click(screen.getByLabelText("email is required"));
    click("Save contract");

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/contracts/contract-1"),
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/contracts");
    expect(JSON.parse(init.body)).toMatchObject({
      name: "Users",
      schema: { required: ["id"] },
    });
  });

  test("keeps_rules_when_the_example_of_a_revision_changes", () => {
    const schema = inferSchema({ id: 1, email: "a@example.com" });
    render(
      <ContractEditor
        initialJson='{"id":1,"email":"a@example.com"}'
        revisionOf={{
          contractId: "contract-1",
          nextRevision: 3,
          schema: { ...schema, required: ["id"] },
        }}
      />,
    );
    type("Example response", '{"id":1,"email":"a@example.com","age":4}');
    click("Review fields");

    expect(screen.getByLabelText("email is required")).not.toBeChecked();
    expect(screen.getByLabelText("age is required")).toBeChecked();
    expect(
      screen.getByRole("button", { name: "Save revision 3" }),
    ).toBeInTheDocument();
  });
});
