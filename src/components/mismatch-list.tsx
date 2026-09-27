import type { ValidationMismatch } from "@/core/contracts/types";

export function MismatchList({
  mismatches,
}: {
  mismatches: ValidationMismatch[];
}) {
  if (mismatches.length === 0) return null;

  return (
    <section className="report-section">
      <div className="section-heading-row">
        <div>
          <p className="eyebrow">Field-level evidence</p>
          <h2>{mismatches.length} contract mismatches</h2>
        </div>
      </div>
      <div className="mismatch-list">
        {mismatches.map((mismatch, index) => (
          <div className="mismatch-row" key={`${mismatch.path}-${mismatch.keyword}-${index}`}>
            <span className="mismatch-index">{String(index + 1).padStart(2, "0")}</span>
            <code>{mismatch.path}</code>
            <span className="keyword-chip">{mismatch.keyword}</span>
            <div className="mismatch-message">
              <p>{mismatch.message}</p>
              <small>
                Expected {mismatch.expected} · received {mismatch.actual}
              </small>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
