import type { ValidationMismatch } from "@/core/contracts/types";
import {
  describeProblem,
  groupProblems,
} from "@/core/validation/describe-result";

export function ProblemList({
  idPrefix = "received",
  linked = true,
  mismatches,
  total,
}: {
  idPrefix?: string;
  /** Links lead to the marked line and need the response on the page. */
  linked?: boolean;
  mismatches: ValidationMismatch[];
  total: number;
}) {
  return (
    <>
      <ol className="problem-list">
        {groupProblems(mismatches).map((group) => {
          const { field, first } = group;
          const { problem, fix } = describeProblem(group);
          const name = <code>{field || "The response"}</code>;
          return (
            <li key={`${field} ${problem}`}>
              <span>
                {linked ? (
                  <a href={`#${idPrefix}${first.path === "/" ? "" : first.path}`}>
                    {name}
                  </a>
                ) : (
                  name
                )}{" "}
                {problem}
              </span>
              <span className="problem-fix">{fix}</span>
            </li>
          );
        })}
      </ol>
      {total > mismatches.length ? (
        <p className="hint">
          Showing the first {mismatches.length} of {total.toLocaleString("en")}{" "}
          problems.
        </p>
      ) : null}
    </>
  );
}
