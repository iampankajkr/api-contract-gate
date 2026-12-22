import { render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { ResultView } from "@/components/result-view";
import { inferSchema } from "@/core/contracts/infer-schema";
import type { JsonValue, Run } from "@/core/contracts/types";
import { validateResponse } from "@/core/validation/validate-response";
import { expectedOrder, sampleOrders } from "@/sample/order-payloads";

function makeRun(overrides: Partial<Run> = {}): Run {
  return {
    id: "run-1",
    checkId: "check-1",
    checkName: "Order",
    version: 1,
    isCurrent: true,
    expected: expectedOrder,
    schema: inferSchema(expectedOrder),
    schemaHash: "a".repeat(64),
    method: "GET",
    targetUrl: "http://localhost:3000/orders/1",
    status: "passed",
    httpStatus: 200,
    durationMs: 18,
    mismatches: [],
    mismatchCount: 0,
    detail: null,
    headerNames: [],
    responseText: JSON.stringify(expectedOrder),
    createdAt: "2026-09-27T08:30:00.000Z",
    ...overrides,
  };
}

function failedRun(expected: JsonValue, received: unknown): Run {
  const schema = inferSchema(expected);
  const { mismatches, mismatchCount } = validateResponse(schema, received);
  return makeRun({
    status: "contract_failed",
    expected,
    schema,
    mismatches,
    mismatchCount,
    responseText: JSON.stringify(received),
  });
}

describe("ResultView", () => {
  test("shows_a_match_with_both_responses_and_the_details", () => {
    render(<ResultView run={makeRun({ headerNames: ["Authorization"] })} />);

    expect(
      screen.getByRole("heading", { name: "The response matches" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^10 fields checked/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Expected response" })).toHaveTextContent("ORD-1001");
    expect(screen.getByRole("region", { name: "Received response" })).toHaveTextContent("ORD-1001");
    expect(screen.getByText("Authorization")).toBeInTheDocument();
    expect(screen.getByText("a".repeat(64))).toBeInTheDocument();
  });

  test("shows_no_request_for_a_pasted_response", () => {
    render(<ResultView run={makeRun({ targetUrl: null, httpStatus: null })} />);

    expect(screen.getByText("Pasted")).toBeInTheDocument();
    expect(screen.queryByText("HTTP status")).not.toBeInTheDocument();
  });

  test("names_each_problem_and_marks_it_in_the_response", () => {
    const { container } = render(
      <ResultView run={failedRun(expectedOrder, sampleOrders.broken)} />,
    );

    expect(
      screen.getByRole("heading", { name: "3 problems in the response" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("listitem").map(({ textContent }) => textContent),
    ).toEqual([
      "total is a stringExpected a number",
      "customer.email is missingExpected a string",
      "items[0].quantity is a stringExpected an integer",
    ]);
    expect(screen.getByRole("link", { name: "change what you expect" })).toHaveAttribute(
      "href",
      "/checks/check-1/edit",
    );

    // Each problem links to its line, which says the same thing.
    const target = screen.getByRole("link", { name: "customer.email" }).getAttribute("href")!;
    const line = container.querySelector(`[id="${target.slice(1)}"]`);
    expect(line).toHaveTextContent('"email" missing');
  });

  test("groups_the_same_problem_in_a_list", () => {
    const received = { items: [{ id: "1" }, { id: 2 }, { id: "3" }] };
    render(<ResultView run={failedRun({ items: [{ id: 1 }] }, received)} />);

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("items[].id is a string in 2 places");
    expect(
      within(screen.getByRole("region", { name: "Received response" })).getAllByText("should be integer"),
    ).toHaveLength(2);
  });

  test("says_when_only_some_problems_are_listed", () => {
    render(
      <ResultView
        run={{ ...failedRun({ id: 1 }, {}), mismatchCount: 2_400 }}
      />,
    );

    expect(
      screen.getByText("Showing the first 1 of 2,400 problems."),
    ).toBeInTheDocument();
  });

  test("shows_results_that_were_saved_without_a_response", () => {
    const run = failedRun({ id: 1 }, {});
    const [mismatch] = run.mismatches;
    render(
      <ResultView
        run={{
          ...run,
          responseText: null,
          mismatches: [{ ...mismatch, field: undefined }],
        }}
      />,
    );

    expect(screen.getByText("/id")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "/id" })).not.toBeInTheDocument();
    expect(screen.getByText(/The response is not shown/)).toBeInTheDocument();
  });

  test.each([
    ["network_failed", null, "The API did not answer"],
    ["http_failed", 404, "The API answered with status 404"],
    ["parse_failed", 200, "The API did not return JSON"],
    ["too_large", 200, "The response is too large to check"],
  ] as const)("explains_%s", (status, httpStatus, title) => {
    render(
      <ResultView
        run={makeRun({
          status,
          httpStatus,
          detail: "The exact reason.",
          responseText: status === "parse_failed" ? "<h1>Sign in</h1>" : null,
        })}
      />,
    );

    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByText("The exact reason.")).toBeInTheDocument();
    expect(screen.queryAllByText("<h1>Sign in</h1>")).toHaveLength(
      status === "parse_failed" ? 1 : 0,
    );
  });

  test("says_when_an_earlier_response_was_compared_again", () => {
    render(<ResultView run={makeRun({ detail: "Compared again." })} />);

    expect(screen.getByText(/^10 fields checked/)).toBeInTheDocument();
    expect(screen.getByText("Compared again.")).toBeInTheDocument();
  });

  test("warns_when_the_expected_response_has_changed_since", () => {
    render(<ResultView run={makeRun({ isCurrent: false })} />);

    expect(screen.getByRole("note")).toHaveTextContent(
      "You changed the expected response after this comparison.",
    );
  });
});
