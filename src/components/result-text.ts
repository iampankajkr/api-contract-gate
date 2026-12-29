import { countLabel, type Outcome } from "@/core/validation/describe-result";

type Tone = "pass" | "fail" | "idle";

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
