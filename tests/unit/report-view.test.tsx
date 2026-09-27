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
    expect(screen.getByText("Revision 1")).toBeInTheDocument();
    expect(screen.getByText("a".repeat(64))).toBeInTheDocument();
    expect(screen.getByText("Current approved revision")).toBeInTheDocument();
  });

  test("shows_field_level_mismatch_rows", () => {
    render(
      <ReportView
        run={runWith("contract_failed", {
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

    expect(screen.getByText("Contract failed")).toBeInTheDocument();
    expect(screen.getByText("/customer/email")).toBeInTheDocument();
    expect(screen.getByText("/total")).toBeInTheDocument();
    expect(screen.getByText("must be number")).toBeInTheDocument();
    expect(screen.getByText("Expected number · received string")).toBeInTheDocument();
  });

  test.each([
    ["network_failed", "The endpoint could not be reached or timed out."],
    ["http_failed", "The endpoint returned HTTP 503."],
    ["parse_failed", "The response body was not valid JSON."],
  ] as const)("shows_the_%s_explanation", (status, explanation) => {
    render(
      <ReportView
        run={runWith(status, {
          httpStatus: status === "http_failed" ? 503 : baseRun.httpStatus,
        })}
      />,
    );

    expect(screen.getByText(explanation)).toBeInTheDocument();
  });

  test("warns_when_the_result_uses_an_older_revision", () => {
    render(<ReportView run={{ ...baseRun, isCurrent: false }} />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "This result is from an older contract revision.",
    );
  });
});
