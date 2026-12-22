import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { ReportView } from "@/components/report-view";
import type {
  ValidationRunWithContract,
  ValidationStatus,
} from "@/core/contracts/types";

const baseRun: ValidationRunWithContract = {
  id: "run-1",
  contractId: "contract-1",
  contractName: "Order Details API",
  revisionId: "revision-1",
  revisionNumber: 1,
  schemaHash: "a".repeat(64),
  targetUrl: "http://localhost:3000/api/sample/orders/ORD-1001?mode=corrected",
  status: "passed",
  httpStatus: 200,
  durationMs: 18,
  mismatches: [],
  mismatchCount: 0,
  detail: null,
  headerNames: [],
  schema: { type: "object" },
  createdAt: "2026-09-27T08:30:00.000Z",
  isCurrent: true,
};

function runWith(
  status: ValidationStatus,
  overrides: Partial<ValidationRunWithContract> = {},
): ValidationRunWithContract {
  return { ...baseRun, status, ...overrides };
}

describe("ReportView", () => {
  test("shows_a_pass_badge_and_reproducibility_metadata", () => {
    render(<ReportView run={baseRun} />);

    expect(screen.getByText("Passed")).toBeInTheDocument();
    expect(screen.getByText("a".repeat(64))).toBeInTheDocument();
    expect(screen.getByText(/revision 1 \(current\)/)).toBeInTheDocument();
  });

  test("shows_field_level_mismatch_rows", () => {
    render(
      <ReportView
        run={runWith("contract_failed", {
          mismatchCount: 240,
          mismatches: [
            {
              path: "/customer/email",
              keyword: "required",
              message: "must have required property 'email'",
              expected: "property to be present",
              actual: "missing",
            },
            {
              path: "/total",
              keyword: "type",
              message: "must be number",
              expected: "number",
              actual: "string",
            },
          ],
        })}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "240 problems to fix" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Showing the first 2.")).toBeInTheDocument();
    expect(screen.getByText("/customer/email")).toBeInTheDocument();
    expect(screen.getByText("/total")).toBeInTheDocument();
    expect(
      screen.getByRole("row", { name: "/total Wrong type number string" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("row", { name: "/customer/email Missing a value nothing" }),
    ).toBeInTheDocument();
  });

  test.each([
    ["network_failed", "The API could not be reached"],
    ["http_failed", "The API did not return a success status"],
    ["parse_failed", "The API did not return JSON"],
    ["too_large", "The response is too large to check"],
  ] as const)("shows_the_%s_reason", (status, title) => {
    render(<ReportView run={runWith(status, { detail: "The exact reason." })} />);

    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByText("The exact reason.")).toBeInTheDocument();
  });

  test("names_request_headers_without_values", () => {
    render(<ReportView run={{ ...baseRun, headerNames: ["Authorization"] }} />);

    expect(screen.getByText("Authorization")).toBeInTheDocument();
  });

  test("warns_when_the_result_uses_an_older_revision", () => {
    render(<ReportView run={{ ...baseRun, isCurrent: false }} />);

    expect(screen.getByRole("note")).toHaveTextContent(
      "The contract has changed since this check.",
    );
    expect(screen.queryByText(/\(current\)/)).not.toBeInTheDocument();
  });
});
