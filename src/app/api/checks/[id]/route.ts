import { NextResponse } from "next/server";

import {
  ApiError,
  readCheckInput,
  readJsonObject,
  respond,
} from "@/server/api";
import { compareAgain } from "@/server/compare-again";
import {
  deleteCheck,
  getCheck,
  updateCheck,
} from "@/server/repositories/checks";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function notFound(): ApiError {
  return new ApiError("CHECK_NOT_FOUND", "This check does not exist.", 404);
}

export function GET(_request: Request, context: RouteContext) {
  return respond(async () => {
    const check = getCheck((await context.params).id);
    if (!check) throw notFound();
    return NextResponse.json(check);
  });
}

export function PUT(request: Request, context: RouteContext) {
  return respond(async () => {
    const input = readCheckInput(await readJsonObject(request));
    const { id } = await context.params;
    const before = getCheck(id);
    if (!before) throw notFound();
    const after = updateCheck(id, input);
    compareAgain(before, after);
    return NextResponse.json(after);
  });
}

export function DELETE(_request: Request, context: RouteContext) {
  return respond(async () => {
    if (!deleteCheck((await context.params).id)) throw notFound();
    return new Response(null, { status: 204 });
  });
}
