import { Comparison } from "@/components/comparison";
import { ProblemList } from "@/components/problem-list";
import { inferSchema } from "@/core/contracts/infer-schema";
import { validateResponse } from "@/core/validation/validate-response";

const expected = {
  orderId: "ORD-1001",
  total: 129.97,
  customer: { name: "Asha Rao", email: "asha@example.com" },
};
const received = {
  orderId: "ORD-1001",
  total: "129.97",
  customer: { name: "Asha Rao" },
};

/** A small real comparison, which explains the app faster than a paragraph. */
export function Example() {
  const { mismatches, mismatchCount } = validateResponse(
    inferSchema(expected),
    received,
  );

  return (
    <figure className="example">
      <figcaption>
        You save the response you expect. The app compares it with a new one
        and tells you what is different:
      </figcaption>
      <Comparison
        expected={expected}
        idPrefix="example"
        mismatches={mismatches}
        received={received}
      />
      <ProblemList
        linked={false}
        mismatches={mismatches}
        total={mismatchCount}
      />
    </figure>
  );
}
