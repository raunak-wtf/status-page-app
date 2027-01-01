import { asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  componentGroups,
  components,
  incidentComponents,
  incidents,
  incidentUpdates,
  pageViews,
  statusPages,
} from "@/db/schema";
import {
  computeOverallStatus,
  isIncidentActive,
  type ComponentStatus,
} from "./status-types";
import { buildComponentUptimeSeries, type ComponentUptimeSeries } from "./uptime";
import { formatDayKey, generateId } from "./utils";

export interface PublicComponentWithUptime {
  id: string;
  groupId: string | null;
  name: string;
  description: string;
  status: ComponentStatus;
  showUptime: boolean;
  uptime: ComponentUptimeSeries;
}

export interface PublicIncidentItem {
  id: string;
  type: string;
  title: string;
  status: string;
  impact: string;
  scheduledFor: string | null;
  scheduledUntil: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  updates: {
    id: string;
    status: string;
    message: string;
    createdAt: string;
  }[];
  componentIds: string[];
  componentNames: string[];
}

export async function loadPublicStatusPage(
  slug: string,
  windowOffset = 0,
  recordView = false
) {
  const db = getDb();
  const [page] = await db
    .select()
    .from(statusPages)
    .where(eq(statusPages.slug, slug))
    .limit(1);

  if (!page || !page.isPublished) {
    return null;
  }

  if (recordView) {
    const todayKey = formatDayKey(new Date());
    db.insert(pageViews)
      .values({
        id: generateId("pv"),
        statusPageId: page.id,
        day: todayKey,
        views: 1,
      })
      .onConflictDoUpdate({
        target: [pageViews.statusPageId, pageViews.day],
        set: { views: sql`${pageViews.views} + 1` },
      })
      .catch(() => {});
  }

  const [groups, allComps, pageIncidents] = await Promise.all([
    db
      .select()
      .from(componentGroups)
      .where(eq(componentGroups.statusPageId, page.id))
      .orderBy(asc(componentGroups.sortOrder), asc(componentGroups.createdAt)),
    db
      .select()
      .from(components)
      .where(eq(components.statusPageId, page.id))
      .orderBy(asc(components.sortOrder), asc(components.createdAt)),
    db
      .select()
      .from(incidents)
      .where(eq(incidents.statusPageId, page.id))
      .orderBy(desc(incidents.createdAt)),
  ]);

  const visibleComps = allComps.filter((c) => c.isVisible);
  const compNameMap = new Map(allComps.map((c) => [c.id, c.name]));

  const [allUpdates, allIncComps] =
    pageIncidents.length > 0
      ? await Promise.all([
          db
            .select()
            .from(incidentUpdates)
            .orderBy(desc(incidentUpdates.createdAt)),
          db.select().from(incidentComponents),
        ])
      : [[], []];

  const daysWindow = page.historyDays || 90;
  const clampedOffset = Math.max(0, Math.min(8, windowOffset));
  const now = new Date();
  const endDate = new Date(
    now.getTime() - clampedOffset * daysWindow * 86400_000
  );
  const startDate = new Date(endDate.getTime() - (daysWindow - 1) * 86400_000);

  const componentsWithUptime: PublicComponentWithUptime[] = visibleComps.map(
    (comp) => {
      const linked = allIncComps.filter((ic) => ic.componentId === comp.id);
      const windows = linked
        .map((ic) => {
          const inc = pageIncidents.find((i) => i.id === ic.incidentId);
          if (!inc) return null;
          const startedAt = inc.scheduledFor
            ? new Date(inc.scheduledFor)
            : new Date(inc.createdAt);
          const endedAt = inc.resolvedAt
            ? new Date(inc.resolvedAt)
            : inc.scheduledUntil && inc.status === "completed"
            ? new Date(inc.scheduledUntil)
            : isIncidentActive(inc.status)
            ? now
            : new Date(inc.updatedAt);

          return {
            id: inc.id,
            title: inc.title,
            type: inc.type,
            status: inc.status,
            impact: inc.impact,
            componentStatus: ic.componentStatus as ComponentStatus,
            startedAt,
            endedAt: endedAt > startedAt ? endedAt : new Date(startedAt.getTime() + 60_000),
          };
        })
        .filter((w): w is NonNullable<typeof w> => w !== null);

      const uptime = buildComponentUptimeSeries(
        windows,
        endDate,
        daysWindow,
        page.uptimeDecimalPlaces
      );

      return {
        id: comp.id,
        groupId: comp.groupId,
        name: comp.name,
        description: comp.description,
        status: comp.status as ComponentStatus,
        showUptime: comp.showUptime,
        uptime,
      };
    }
  );

  const serializedIncidents: PublicIncidentItem[] = pageIncidents.map((inc) => {
    const linkedIds = allIncComps
      .filter((ic) => ic.incidentId === inc.id)
      .map((ic) => ic.componentId);
    return {
      id: inc.id,
      type: inc.type,
      title: inc.title,
      status: inc.status,
      impact: inc.impact,
      scheduledFor: inc.scheduledFor ? inc.scheduledFor.toISOString() : null,
      scheduledUntil: inc.scheduledUntil ? inc.scheduledUntil.toISOString() : null,
      resolvedAt: inc.resolvedAt ? inc.resolvedAt.toISOString() : null,
      createdAt: inc.createdAt.toISOString(),
      updatedAt: inc.updatedAt.toISOString(),
      updates: allUpdates
        .filter((u) => u.incidentId === inc.id)
        .map((u) => ({
          id: u.id,
          status: u.status,
          message: u.message,
          createdAt: u.createdAt.toISOString(),
        })),
      componentIds: linkedIds,
      componentNames: linkedIds
        .map((id) => compNameMap.get(id))
        .filter((n): n is string => Boolean(n)),
    };
  });

  const activeIncidents = serializedIncidents.filter((i) =>
    isIncidentActive(i.status)
  );
  const hasActiveMaint = activeIncidents.some(
    (i) => i.type === "maintenance" && i.status === "in_progress"
  );

  const overall = computeOverallStatus(
    visibleComps.map((c) => c.status as ComponentStatus),
    hasActiveMaint
  );

  const rangeLabel = `${startDate.toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  })} - ${endDate.toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  })}`;

  return {
    page,
    groups,
    components: componentsWithUptime,
    incidents: serializedIncidents,
    activeIncidents,
    overall,
    windowOffset: clampedOffset,
    rangeLabel,
  };
}
