import { NextRequest, NextResponse } from "next/server";

import { brokenOrder, correctedOrder } from "@/sample/order-payloads";

interface RouteContext {
  params: Promise<{ orderId: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const mode = request.nextUrl.searchParams.get("mode");
  const { orderId } = await context.params;

  if (mode !== "broken" && mode !== "corrected") {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_SAMPLE_MODE",
          message: "Query parameter mode must be broken or corrected",
        },
      },
      { status: 400 },
    );
  }

  const payload = mode === "broken" ? brokenOrder : correctedOrder;
  return NextResponse.json({ ...payload, orderId });
}
