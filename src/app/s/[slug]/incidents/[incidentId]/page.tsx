import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import { ArrowLeft, Calendar, CheckCircle2, Clock } from "lucide-react";
import { getDb } from "@/db";
import {
  components,
  incidentComponents,
  incidents,
  incidentUpdates,
  statusPages,
} from "@/db/schema";
import { IMPACT_META, type IncidentImpact } from "@/lib/status-types";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function PublicIncidentDetailPage({
  params,
}: {
  params: Promise<{ slug: string; incidentId: string }>;
}) {
  const { slug, incidentId } = await params;
  const db = getDb();

  const [page] = await db
    .select()
    .from(statusPages)
    .where(eq(statusPages.slug, slug))
    .limit(1);

  if (!page || !page.isPublished) {
    notFound();
  }

  const [incident] = await db
    .select()
    .from(incidents)
    .where(
      and(eq(incidents.id, incidentId), eq(incidents.statusPageId, page.id))
    )
    .limit(1);

  if (!incident) {
    notFound();
  }

  const [updates, linkedComps] = await Promise.all([
    db
      .select()
      .from(incidentUpdates)
      .where(eq(incidentUpdates.incidentId, incident.id))
      .orderBy(desc(incidentUpdates.createdAt)),
    db
      .select()
      .from(incidentComponents)
      .where(eq(incidentComponents.incidentId, incident.id)),
  ]);

  const affectedIds = linkedComps.map((lc) => lc.componentId);
  const affectedComponentRows =
    affectedIds.length > 0
      ? await db
          .select()
          .from(components)
          .where(inArray(components.id, affectedIds))
      : [];

  const isDark = page.theme !== "light";
  const impactMeta =
    IMPACT_META[incident.impact as IncidentImpact] || IMPACT_META.minor;

  return (
    <div
      className={`min-h-screen ${
        isDark
          ? "bg-black bg-dither-glow text-white"
          : "bg-[#f7f7f6] text-zinc-900"
      }`}
    >
      <div className="mx-auto max-w-3xl px-4 py-10">
        <div className="mb-8 flex items-center justify-between">
          <Link
            href={`/s/${page.slug}`}
            className={`inline-flex items-center gap-1.5 text-xs font-medium hover:underline ${
              isDark ? "text-zinc-400" : "text-zinc-600"
            }`}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {page.name}
          </Link>
          <Link
            href={`/s/${page.slug}/history`}
            className={`text-xs hover:underline ${
              isDark ? "text-zinc-400" : "text-zinc-600"
            }`}
          >
            All history
          </Link>
        </div>

        <div
          className={`rounded-2xl border p-6 mb-8 ${
            isDark
              ? "border-zinc-800 bg-[#121316]"
              : "border-zinc-200 bg-white"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium capitalize ${impactMeta.badgeClass}`}
            >
              {incident.type === "maintenance"
                ? "Scheduled Maintenance"
                : `${impactMeta.label} impact`}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${
                incident.status === "resolved" || incident.status === "completed"
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "bg-zinc-800 text-zinc-200"
              }`}
            >
              {incident.status.replace(/_/g, " ")}
            </span>
          </div>

          <h1 className="text-xl font-semibold tracking-tight">
            {incident.title}
          </h1>

          <div
            className={`mt-3 flex flex-wrap items-center gap-4 text-xs ${
              isDark ? "text-zinc-400" : "text-zinc-500"
            }`}
          >
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              Started {formatDateTime(incident.createdAt)}
            </span>
            {incident.resolvedAt && (
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Resolved {formatDateTime(incident.resolvedAt)}
              </span>
            )}
            {incident.scheduledFor && (
              <span className="inline-flex items-center gap-1 text-blue-400">
                <Calendar className="h-3.5 w-3.5" />
                Window: {formatDateTime(incident.scheduledFor)}
                {incident.scheduledUntil
                  ? ` — ${formatDateTime(incident.scheduledUntil)}`
                  : ""}
              </span>
            )}
          </div>

          {affectedComponentRows.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 pt-4 border-t border-zinc-800/50">
              <span
                className={`text-xs ${
                  isDark ? "text-zinc-400" : "text-zinc-500"
                }`}
              >
                Affected components:
              </span>
              {affectedComponentRows.map((c) => (
                <span
                  key={c.id}
                  className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                    isDark
                      ? "bg-zinc-800 text-zinc-200"
                      : "bg-zinc-100 text-zinc-800"
                  }`}
                >
                  {c.name}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Timeline Updates */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold">Updates</h2>
          <div className="space-y-3">
            {updates.map((upd) => (
              <div
                key={upd.id}
                className={`rounded-xl border p-5 ${
                  isDark
                    ? "border-zinc-800 bg-[#121316]"
                    : "border-zinc-200 bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold capitalize">
                    {upd.status.replace(/_/g, " ")}
                  </span>
                  <span
                    className={`text-xs ${
                      isDark ? "text-zinc-500" : "text-zinc-400"
                    }`}
                  >
                    {formatDateTime(upd.createdAt)}
                  </span>
                </div>
                <p
                  className={`text-sm leading-relaxed whitespace-pre-wrap ${
                    isDark ? "text-zinc-300" : "text-zinc-700"
                  }`}
                >
                  {upd.message}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
