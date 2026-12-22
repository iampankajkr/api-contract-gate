import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, test } from "vitest";

import { inferSchema } from "@/core/contracts/infer-schema";
import type { JsonSchema, JsonValue } from "@/core/contracts/types";
import { collectMismatches } from "@/core/validation/collect-mismatches";
import { validateResponse } from "@/core/validation/validate-response";

/** Small seeded generator, so a failure can be reproduced. */
function createRandom(seed: number) {
  return () => {
    seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return seed / 4_294_967_296;
  };
}

function randomValue(random: () => number, depth = 3): JsonValue {
  const choice = Math.floor(random() * (depth > 0 ? 7 : 5));
  const pick = () => randomValue(random, depth - 1);
  switch (choice) {
    case 0: return null;
    case 1: return random() < 0.5;
    case 2: return Math.floor(random() * 10);
    case 3: return random() * 10;
    case 4: return "text";
    case 5: return Array.from({ length: Math.floor(random() * 4) }, pick);
    default:
      return Object.fromEntries(
        ["a", "b/c", "~d", "constructor"]
          .filter(() => random() < 0.6)
          .map((name) => [name, pick()]),
      );
  }
}

function closeObjects(schema: JsonSchema): JsonSchema {
  return JSON.parse(
    JSON.stringify(schema).replaceAll(
      '"additionalProperties":true',
      '"additionalProperties":false',
    ),
  ) as JsonSchema;
}

describe("collectMismatches", () => {
  // Compiles a thousand schemas, which is slow on a busy machine.
  test("finds_exactly_the_problems_Ajv_finds", { timeout: 30_000 }, () => {
    const random = createRandom(42);
    const ajv = new Ajv2020({
      allErrors: true,
      allowUnionTypes: true,
      ownProperties: true,
      validateSchema: false,
    });
    let failures = 0;

    for (let round = 0; round < 1_000; round += 1) {
      const inferred = inferSchema(randomValue(random));
      const schema = round % 2 ? inferred : closeObjects(inferred);
      const body = randomValue(random);
      const validate = ajv.compile(schema);
      validate(body);
      const fromAjv = (validate.errors ?? []).map(
        ({ keyword, instancePath, message, params }) => {
          const name = params.missingProperty ?? params.additionalProperty;
          const suffix =
            name === undefined
              ? ""
              : `/${name.replaceAll("~", "~0").replaceAll("/", "~1")}`;
          return [
            keyword,
            instancePath + suffix || "/",
            keyword === "type" ? "" : message,
          ].join(" ");
        },
      );
      const found = collectMismatches(schema, body, Infinity);

      expect(
        found.mismatches
          .map(({ keyword, path, message }) =>
            [keyword, path, keyword === "type" ? "" : message].join(" "),
          )
          .sort(),
      ).toEqual(fromAjv.sort());
      expect(found.mismatchCount).toBe(fromAjv.length);
      failures += fromAjv.length;
    }

    expect(failures).toBeGreaterThan(500);
  });

  test("handles_millions_of_problems_without_building_them", () => {
    const row = Object.fromEntries(
      Array.from({ length: 20 }, (_, index) => [`field${index}`, 1]),
    );
    const body = Array.from({ length: 300_000 }, () => ({}));
    const result = validateResponse(inferSchema([row]), body);

    expect(result.mismatchCount).toBe(6_000_000);
    expect(result.mismatches).toHaveLength(100);
  });
});
