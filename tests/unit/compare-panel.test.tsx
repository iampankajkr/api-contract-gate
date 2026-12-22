import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { ComparePanel } from "@/components/compare-panel";
import { EMPTY_REQUEST } from "@/core/http/api-request";

const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh }),
}));

function show(startWith: "api" | "paste" = "api") {
  render(
    <ComparePanel
      checkId="check-1"
      isSample={false}
      needsAccess={false}
      request={{ ...EMPTY_REQUEST, url: "http://localhost:8080/orders/1001" }}
      startWith={startWith}
    />,
  );
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("ComparePanel", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  test("points_out_an_address_of_another_API", () => {
    show();
    type("API address", "https://test.example.com/orders/1002?full=1");
    expect(screen.queryByRole("note")).not.toBeInTheDocument();

    type("API address", "http://localhost:8080/customers/7");
    expect(screen.getByRole("note")).toHaveTextContent("a different API");
    expect(screen.getByRole("link", { name: "create a new check" })).toHaveAttribute(
      "href",
      "/checks/new",
    );
  });

  test("compares_a_pasted_response_and_shows_why_one_was_refused", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ error: { message: "This is not valid JSON." } }, { status: 400 }),
      )
      .mockResolvedValueOnce(Response.json({ runId: "run-1" }, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    show("paste");
    const compare = () =>
      fireEvent.click(screen.getByRole("button", { name: "Compare" }));

    type("Response to compare (JSON)", "{");
    compare();
    expect(await screen.findByRole("alert")).toHaveTextContent("not valid JSON");

    type("Response to compare (JSON)", "{}");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    compare();
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/checks/check-1/run",
      expect.objectContaining({ body: '{"responseText":"{}"}' }),
    );
  });
});
