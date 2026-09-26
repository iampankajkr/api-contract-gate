import type { ValidationStatus } from "@/core/contracts/types";

const labels: Record<ValidationStatus, string> = {
  passed: "Passed",
  contract_failed: "Contract failed",
  http_failed: "HTTP failed",
  network_failed: "Network failed",
  parse_failed: "Parse failed",
};

export function StatusBadge({ status }: { status: ValidationStatus }) {
  return (
    <span className={`status-badge status-${status}`}>{labels[status]}</span>
  );
}
