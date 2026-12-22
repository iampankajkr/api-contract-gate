import { NextResponse } from "next/server";

import { inferSchema } from "@/core/contracts/infer-schema";
import { EMPTY_REQUEST } from "@/core/http/api-request";
import {
  expectedOrder,
  SAMPLE_CHECK_NAME,
  SAMPLE_PATH,
} from "@/sample/order-payloads";
import { createCheck, listChecks } from "@/server/repositories/checks";

/** Opens the sample check, creating it the first time. */
export function POST(request: Request) {
  const existing = listChecks().find(
    ({ name, targetUrl }) =>
      name === SAMPLE_CHECK_NAME && targetUrl?.includes(SAMPLE_PATH),
  );
  const targetUrl = `http://${request.headers.get("host")}${SAMPLE_PATH}?response=broken`;
  const { id } =
    existing ??
    createCheck({
      name: SAMPLE_CHECK_NAME,
      request: { ...EMPTY_REQUEST, url: targetUrl },
      expected: expectedOrder,
      schema: inferSchema(expectedOrder),
    });

  return NextResponse.json({ id, targetUrl }, { status: 201 });
}
