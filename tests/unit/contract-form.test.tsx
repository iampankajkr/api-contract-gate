import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import NewContractPage from "@/app/contracts/new/page";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

describe("new contract form", () => {
  beforeEach(() => {
    push.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("keeps_invalid_expected_JSON_visible", () => {
    render(<NewContractPage />);
    const editor = screen.getByLabelText("Expected JSON");

    fireEvent.change(editor, { target: { value: "{" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview Contract" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Expected JSON must be valid JSON",
    );
    expect(editor).toHaveValue("{");
  });

  test("renders_an_inferred_schema_preview_for_valid_JSON", () => {
    render(<NewContractPage />);
    const editor = screen.getByLabelText("Expected JSON");

    fireEvent.change(editor, {
      target: { value: '{"orderId":"ORD-1001","total":129.97}' },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview Contract" }));

    expect(
      screen.getByRole("heading", { name: "Schema preview" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/"required"/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save Revision 1" }),
    ).toBeInTheDocument();
  });

  test("saves_and_navigates_to_the_contract_details_page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            id: "contract-1",
            name: "Order Details API",
          },
          { status: 201 },
        ),
      ),
    );
    render(<NewContractPage />);

    fireEvent.change(screen.getByLabelText("Contract name"), {
      target: { value: "Order Details API" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview Contract" }));
    fireEvent.click(screen.getByRole("button", { name: "Save Revision 1" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/contracts/contract-1"));
  });
});
