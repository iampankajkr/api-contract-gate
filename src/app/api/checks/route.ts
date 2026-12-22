import { NextResponse } from "next/server";

import { readCheckInput, readJsonObject, respond } from "@/server/api";
import { createCheck, listChecks } from "@/server/repositories/checks";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ checks: listChecks() });
}

export function POST(request: Request) {
  return respond(async () =>
    NextResponse.json(
      createCheck(readCheckInput(await readJsonObject(request))),
      { status: 201 },
    ),
  );
}
