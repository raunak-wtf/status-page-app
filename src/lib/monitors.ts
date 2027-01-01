import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  components,
  incidentComponents,
  incidents,
  incidentUpdates,
  monitorChecks,
  monitors,
  statusPages,
  type Monitor,
} from "@/db/schema";
import { dispatchIncidentNotifications } from "./notifications";
import { generateId } from "./utils";

export interface MonitorRunResult {
  monitorId: string;
  name: string;
  ok: boolean;
  statusCode: number | null;
  latencyMs: number;
  status: "up" | "degraded" | "down";
  error: string | null;
}

export async function runSingleMonitor(monitor: Monitor): Promise<MonitorRunResult> {
  const db = getDb();
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), monitor.timeoutMs || 10000);

  let ok = false;
  let statusCode: number | null = null;
  let errorMsg: string | null = null;

  try {
    const res = await fetch(monitor.url, {
      method: monitor.method || "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": "StatusPage-Monitor/1.0",
      },
    });
    statusCode = res.status;
    ok = res.status === monitor.expectedStatus;
    if (!ok) {
      errorMsg = `Expected HTTP ${monitor.expectedStatus}, received ${res.status}`;
    }
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Request failed";
  } finally {
    clearTimeout(timeout);
  }

  const latencyMs = Math.max(1, Date.now() - started);
  const consecutiveFailures = ok ? 0 : monitor.consecutiveFailures + 1;
  const nextStatus: "up" | "degraded" | "down" = ok
    ? "up"
    : consecutiveFailures >= 2
    ? "down"
    : "degraded";

  const now = new Date();

  await db.insert(monitorChecks).values({
    id: generateId("chk"),
    monitorId: monitor.id,
    ok,
    statusCode,
    latencyMs,
    error: errorMsg,
    checkedAt: now,
  });

  await db
    .update(monitors)
    .set({
      lastStatus: nextStatus,
      lastLatencyMs: latencyMs,
      lastStatusCode: statusCode,
      lastError: errorMsg,
      lastCheckedAt: now,
      consecutiveFailures,
      updatedAt: now,
    })
    .where(eq(monitors.id, monitor.id));

  // Auto-update linked component status
  if (monitor.autoUpdateComponent && monitor.componentId) {
    const nextCompStatus =
      nextStatus === "up"
        ? "operational"
        : nextStatus === "down"
        ? "major_outage"
        : "degraded_performance";

    await db
      .update(components)
      .set({ status: nextCompStatus, updatedAt: now })
      .where(
        and(
          eq(components.id, monitor.componentId),
          eq(components.statusPageId, monitor.statusPageId)
        )
      );
  }

  // Auto-create incident on 2nd consecutive failure
  if (monitor.autoCreateIncident && !ok && consecutiveFailures === 2) {
    const [page] = await db
      .select()
      .from(statusPages)
      .where(eq(statusPages.id, monitor.statusPageId))
      .limit(1);

    if (page) {
      const incidentId = generateId("inc");
      const title = `${monitor.name} is experiencing an outage`;
      const message = `Automated monitor detected consecutive failures for ${monitor.name} (${monitor.url}). Last error: ${
        errorMsg || "Unreachable"
      }.`;

      await db.insert(incidents).values({
        id: incidentId,
        statusPageId: monitor.statusPageId,
        type: "incident",
        title,
        status: "investigating",
        impact: "major",
        notifySubscribers: true,
      });

      await db.insert(incidentUpdates).values({
        id: generateId("upd"),
        incidentId,
        status: "investigating",
        message,
        notifySubscribers: true,
      });

      let affectedNames: string[] = [];
      if (monitor.componentId) {
        await db.insert(incidentComponents).values({
          id: generateId("ic"),
          incidentId,
          componentId: monitor.componentId,
          componentStatus: "major_outage",
        });
        const [comp] = await db
          .select({ name: components.name })
          .from(components)
          .where(eq(components.id, monitor.componentId))
          .limit(1);
        if (comp) affectedNames = [comp.name];
      }

      await dispatchIncidentNotifications({
        statusPageId: page.id,
        pageName: page.name,
        pageSlug: page.slug,
        incidentId,
        incidentTitle: title,
        incidentType: "incident",
        status: "investigating",
        message,
        affectedComponentIds: monitor.componentId ? [monitor.componentId] : [],
        affectedComponentNames: affectedNames,
      }).catch(() => {});
    }
  }

  return {
    monitorId: monitor.id,
    name: monitor.name,
    ok,
    statusCode,
    latencyMs,
    status: nextStatus,
    error: errorMsg,
  };
}

export async function runAllActiveMonitors(): Promise<MonitorRunResult[]> {
  const db = getDb();
  const active = await db
    .select()
    .from(monitors)
    .where(eq(monitors.isActive, true));

  const results = await Promise.all(active.map((m) => runSingleMonitor(m)));
  return results;
}
