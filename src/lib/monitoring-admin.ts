import { NextResponse } from "next/server";
import type { ErrorProject } from "@/db/schema";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";
import { RANGES, type Range } from "@/lib/monitoring-core";

/** Returns the error response, or null when the admin request may proceed. */
export async function guardAdmin(request: Request, mutating = false) {
  if (mutating && !isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  if (!(await getCurrentUser())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

export function notFound(what: string) {
  return NextResponse.json({ error: `${what} not found` }, { status: 404 });
}

export function parseRange(params: URLSearchParams): Range {
  return RANGES.find((r) => r === params.get("range")) ?? "24h";
}

/** Never includes the key hash. */
export function projectView(row: ErrorProject) {
  return {
    id: row.id,
    name: row.name,
    componentId: row.componentId,
    keyPrefix: row.keyPrefix,
    revokedAt: row.revokedAt,
    lastUsedAt: row.lastUsedAt,
    createdAt: row.createdAt,
  };
}
