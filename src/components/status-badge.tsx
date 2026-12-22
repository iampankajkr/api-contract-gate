import type { ValidationStatus } from "@/core/contracts/types";

const labels: Record<ValidationStatus, string> = {
  passed: "Passed",
  contract_failed: "Does not match",
  http_failed: "HTTP error",
  network_failed: "No response",
  parse_failed: "Not JSON",
  too_large: "Too large",
};

export function StatusBadge({ status }: { status: ValidationStatus }) {
  return (
    <span
      className={`status-badge ${status === "passed" ? "status-passed" : "status-failed"}`}
    >
      {labels[status]}
    </span>
  );
}
