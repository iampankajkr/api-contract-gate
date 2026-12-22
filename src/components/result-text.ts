import { countLabel } from "@/components/format";
import type { ValidationStatus } from "@/core/contracts/types";

type Tone = "pass" | "fail" | "idle";

interface Outcome {
  status: ValidationStatus;
  mismatchCount: number;
}

/** A few words for lists. */
export function shortResult(outcome: Outcome | null): {
  label: string;
  tone: Tone;
} {
  if (!outcome) return { label: "Not compared yet", tone: "idle" };
  switch (outcome.status) {
    case "passed":
      return { label: "Matches", tone: "pass" };
    case "contract_failed":
      return { label: countLabel(outcome.mismatchCount, "problem"), tone: "fail" };
    case "http_failed":
      return { label: "API error", tone: "fail" };
    case "network_failed":
      return { label: "No answer", tone: "fail" };
    case "parse_failed":
      return { label: "Not JSON", tone: "fail" };
    case "too_large":
      return { label: "Too large", tone: "fail" };
  }
}

/** The heading of a result. */
export function resultTitle({
  status,
  mismatchCount,
  httpStatus,
}: Outcome & { httpStatus: number | null }): string {
  switch (status) {
    case "passed":
      return "The response matches";
    case "contract_failed":
      return `${countLabel(mismatchCount, "problem")} in the response`;
    case "http_failed":
      return `The API answered with status ${httpStatus}`;
    case "network_failed":
      return "The API did not answer";
    case "parse_failed":
      return "The API did not return JSON";
    case "too_large":
      return "The response is too large to check";
  }
}
