import type { ValidationMismatch } from "@/core/contracts/types";

interface ProblemGroup {
  field: string;
  first: ValidationMismatch;
  count: number;
}

/** A wrong field in a list fails once per item. One row covers them all. */
export function groupProblems(mismatches: ValidationMismatch[]): ProblemGroup[] {
  const groups = new Map<string, ProblemGroup>();
  for (const mismatch of mismatches) {
    const exact = mismatch.field ?? mismatch.path;
    const field = exact.replace(/\[\d+\]/g, "[]");
    const key = [field, mismatch.keyword, mismatch.actual].join("\n");
    const group = groups.get(key);
    if (group) {
      group.count += 1;
      group.field = field;
    } else {
      groups.set(key, { field: exact, first: mismatch, count: 1 });
    }
  }
  return [...groups.values()];
}

const article = (type: string) => (/^[aeiou]/.test(type) ? "an" : "a");

function withArticle(type: string): string {
  return type === "null" || type === "any value"
    ? type
    : `${article(type)} ${type}`;
}

function describe({ keyword, expected, actual }: ValidationMismatch) {
  if (keyword === "required") {
    return { problem: "is missing", fix: `Expected ${withArticle(expected)}` };
  }
  if (keyword === "type") {
    return {
      problem: `is ${withArticle(actual)}`,
      fix: `Expected ${withArticle(expected)}`,
    };
  }
  return { problem: "is not expected here", fix: "Remove it" };
}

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
        {groupProblems(mismatches).map(({ field, first, count }) => {
          const { problem, fix } = describe(first);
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
                {count > 1 ? ` in ${count} places` : ""}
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
