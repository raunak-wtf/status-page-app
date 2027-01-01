import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { incidents, incidentUpdates, statusPages } from "@/db/schema";
import { getAppUrl } from "@/lib/utils";

function xmlEscape(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const db = getDb();

  const [page] = await db
    .select()
    .from(statusPages)
    .where(eq(statusPages.slug, slug))
    .limit(1);

  if (!page || !page.isPublished || !page.allowRssSubscriptions) {
    return new NextResponse("RSS feed not found", { status: 404 });
  }

  const recentIncidents = await db
    .select()
    .from(incidents)
    .where(eq(incidents.statusPageId, page.id))
    .orderBy(desc(incidents.createdAt))
    .limit(30);

  const updates =
    recentIncidents.length > 0
      ? await db
          .select()
          .from(incidentUpdates)
          .orderBy(desc(incidentUpdates.createdAt))
      : [];

  const appUrl = getAppUrl();
  const pageUrl = `${appUrl}/s/${page.slug}`;

  const itemsXml = recentIncidents
    .map((inc) => {
      const latestUpdate = updates.find((u) => u.incidentId === inc.id);
      const description = latestUpdate
        ? `[${inc.status.replace(/_/g, " ")}] ${latestUpdate.message}`
        : `Status: ${inc.status.replace(/_/g, " ")}`;
      return `    <item>
      <title>${xmlEscape(inc.title)}</title>
      <link>${xmlEscape(`${pageUrl}/incidents/${inc.id}`)}</link>
      <guid isPermaLink="false">${xmlEscape(inc.id)}</guid>
      <pubDate>${new Date(inc.createdAt).toUTCString()}</pubDate>
      <description>${xmlEscape(description)}</description>
    </item>`;
    })
    .join("\n");

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${xmlEscape(page.name)}</title>
    <link>${xmlEscape(pageUrl)}</link>
    <description>${xmlEscape(page.description || `Status updates for ${page.name}`)}</description>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${itemsXml}
  </channel>
</rss>`;

  return new NextResponse(rss, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=60",
    },
  });
}
