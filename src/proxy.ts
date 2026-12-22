import { NextResponse, type NextRequest } from "next/server";

import { refuseRequest } from "@/server/request-guard";

export function proxy(request: NextRequest) {
  const refusal = refuseRequest(request);
  if (!refusal) return NextResponse.next();

  const { status, ...error } = refusal;
  return NextResponse.json({ error }, { status });
}

export const config = {
  // Static assets hold no user data and are requested on every page.
  matcher: ["/((?!_next/static|_next/image).*)"],
};
