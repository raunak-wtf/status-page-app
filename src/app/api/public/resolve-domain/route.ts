import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { statusPages } from "@/db/schema";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const host = (url.searchParams.get("host") || "").toLowerCase().trim();
  if (!host) {
    return NextResponse.json({ slug: null });
  }

  try {
    const db = getDb();
    const [page] = await db
      .select({ slug: statusPages.slug })
      .from(statusPages)
      .where(
        and(eq(statusPages.customDomain, host), eq(statusPages.isPublished, true))
      )
      .limit(1);

    return NextResponse.json(
      { slug: page?.slug ?? null },
      { headers: { "Cache-Control": "public, max-age=60" } }
    );
  } catch {
    return NextResponse.json({ slug: null });
  }
}
