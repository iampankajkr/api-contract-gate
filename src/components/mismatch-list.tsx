import { countLabel } from "@/components/format";
import type { ValidationMismatch } from "@/core/contracts/types";

const problemNames: Record<string, string> = {
  required: "Missing",
  type: "Wrong type",
  additionalProperties: "Unexpected field",
};

export function MismatchList({
  mismatches,
  total,
}: {
  mismatches: ValidationMismatch[];
  total: number;
}) {
  if (mismatches.length === 0) return null;

  return (
    <section aria-labelledby="mismatch-title" className="card">
      <h2 id="mismatch-title">{countLabel(total, "problem")} to fix</h2>
      {total > mismatches.length ? (
        <p className="section-copy">Showing the first {mismatches.length}.</p>
      ) : null}
      <div className="table-scroll">
        <table className="mismatch-table">
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">Problem</th>
              <th scope="col">Expected</th>
              <th scope="col">Received</th>
            </tr>
          </thead>
          <tbody>
            {mismatches.map((mismatch, index) => (
              <tr key={index}>
                <th scope="row"><code>{mismatch.path}</code></th>
                <td>{problemNames[mismatch.keyword] ?? mismatch.message}</td>
                <td>
                  {mismatch.keyword === "required"
                    ? "a value"
                    : mismatch.expected}
                </td>
                <td>
                  {mismatch.keyword === "required" ? "nothing" : mismatch.actual}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
