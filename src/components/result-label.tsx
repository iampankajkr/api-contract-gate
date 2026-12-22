import { shortResult } from "@/components/result-text";
import type { ValidationStatus } from "@/core/contracts/types";

export function ResultLabel({
  outcome,
}: {
  outcome: { status: ValidationStatus; mismatchCount: number } | null;
}) {
  const { label, tone } = shortResult(outcome);
  return <span className={`result-label tone-${tone}`}>{label}</span>;
}
