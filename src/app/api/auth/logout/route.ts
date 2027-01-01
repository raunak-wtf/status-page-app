import { NextResponse } from "next/server";
import { destroyCurrentSession, isSameOriginRequest } from "@/lib/auth";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  await destroyCurrentSession();
  return NextResponse.json({ ok: true });
}
