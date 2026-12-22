import { NextResponse, type NextRequest } from "next/server";

import { sampleOrders } from "@/sample/order-payloads";

export function GET(request: NextRequest) {
  const response = request.nextUrl.searchParams.get("response");
  if (response !== "broken" && response !== "fixed") {
    return NextResponse.json(
      { error: "Set response to broken or fixed" },
      { status: 400 },
    );
  }
  return NextResponse.json(sampleOrders[response]);
}
