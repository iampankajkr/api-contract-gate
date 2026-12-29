import type {
  ValidationMismatch,
  ValidationStatus,
} from "@/core/contracts/types";

export interface Outcome {
  status: ValidationStatus;
  mismatchCount: number;
}

export interface ProblemGroup {
  field: string;
  first: ValidationMismatch;
  count: number;
}

export function countLabel(count: number, singular: string): string {
  return `${count.toLocaleString("en")} ${singular}${count === 1 ? "" : "s"}`;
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

/** Says what is wrong with a group of fields and how to fix it. */
export function describeProblem({ first, count }: ProblemGroup): {
  problem: string;
  fix: string;
} {
  const { keyword, expected, actual } = first;
  const places = count > 1 ? ` in ${count} places` : "";
  if (keyword === "required") {
    return {
      problem: `is missing${places}`,
      fix: `Expected ${withArticle(expected)}`,
    };
  }
  if (keyword === "type") {
    return {
      problem: `is ${withArticle(actual)}${places}`,
      fix: `Expected ${withArticle(expected)}`,
    };
  }
  return { problem: `is not expected here${places}`, fix: "Remove it" };
}
