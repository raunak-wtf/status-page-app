/** Database side of site monitoring. neon-http: every write is a single atomic statement. */
import { and, eq, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { errorEvents, errorGroups, errorProjects, errorStats } from "@/db/schema";
import {
  LIMITS,
  fingerprint,
  sha256Hex,
  type NormalizedEvent,
} from "@/lib/monitoring-core";
import { generateId } from "@/lib/utils";

/**
 * Authenticates the key and counts the request against its one minute window in
 * one statement. Returns null for unknown or revoked keys.
 */
export async function claimProject(apiKey: string) {
  const expired = sql`${errorProjects.rateWindowStart} < now() - interval '1 minute'`;
  const [project] = await getDb()
    .update(errorProjects)
    .set({
      rateCount: sql`case when ${expired} then 1 else ${errorProjects.rateCount} + 1 end`,
      rateWindowStart: sql`case when ${expired} then now() else ${errorProjects.rateWindowStart} end`,
      lastUsedAt: sql`now()`,
    })
    .where(
      and(
        eq(errorProjects.keyHash, await sha256Hex(apiKey)),
        isNull(errorProjects.revokedAt)
      )
    )
    .returning({
      id: errorProjects.id,
      statusPageId: errorProjects.statusPageId,
      rateCount: errorProjects.rateCount,
    });
  return project ?? null;
}

async function recordStats(
  projectId: string,
  events: NormalizedEvent[],
  totalRequests: number
) {
  const buckets = new Map<number, { errors: number; failed: number; total: number }>();
  const bucket = (date: Date) => {
    const hour = Math.floor(date.getTime() / 3_600_000) * 3_600_000;
    let entry = buckets.get(hour);
    if (!entry) buckets.set(hour, (entry = { errors: 0, failed: 0, total: 0 }));
    return entry;
  };
  for (const event of events) {
    bucket(event.occurredAt)[event.kind === "request" ? "failed" : "errors"] += event.count;
  }
  if (totalRequests > 0) bucket(new Date()).total += totalRequests;
  if (buckets.size === 0) return;

  await getDb()
    .insert(errorStats)
    .values(
      Array.from(buckets, ([hour, b]) => ({
        id: generateId("est"),
        projectId,
        hour: new Date(hour),
        errors: b.errors,
        failedRequests: b.failed,
        totalRequests: b.total,
      }))
    )
    .onConflictDoUpdate({
      target: [errorStats.projectId, errorStats.hour],
      set: {
        errors: sql`${errorStats.errors} + excluded.errors`,
        failedRequests: sql`${errorStats.failedRequests} + excluded.failed_requests`,
        totalRequests: sql`${errorStats.totalRequests} + excluded.total_requests`,
      },
    });
}

/** Stores a batch. Returns how many events were dropped by the group cap. */
export async function ingestEvents(
  project: { id: string; statusPageId: string },
  events: NormalizedEvent[],
  totalRequests: number
): Promise<number> {
  const db = getDb();
  await recordStats(project.id, events, totalRequests);
  if (events.length === 0) return 0;

  const keyed = await Promise.all(
    events.map(async (event) => ({ event, key: await fingerprint(event) }))
  );
  // One row per fingerprint: an upsert cannot touch the same row twice.
  const batch = new Map<string, NormalizedEvent & { first: Date }>();
  for (const { event, key } of keyed) {
    const seen = batch.get(key);
    if (!seen) {
      batch.set(key, { ...event, first: event.occurredAt });
      continue;
    }
    const latest = event.occurredAt >= seen.occurredAt ? event : seen;
    batch.set(key, {
      ...latest,
      count: seen.count + event.count,
      first: event.occurredAt < seen.first ? event.occurredAt : seen.first,
    });
  }

  const existing = await db
    .select({ fingerprint: errorGroups.fingerprint })
    .from(errorGroups)
    .where(
      and(
        eq(errorGroups.projectId, project.id),
        inArray(errorGroups.fingerprint, [...batch.keys()])
      )
    );
  const known = new Set(existing.map((row) => row.fingerprint));
  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(errorGroups)
    .where(eq(errorGroups.projectId, project.id));
  let room = LIMITS.groupsPerProject - total;
  const accepted = [...batch].filter(([key]) => known.has(key) || room-- > 0);
  const dropped = batch.size - accepted.length;
  if (accepted.length === 0) return events.length;

  const groups = await db
    .insert(errorGroups)
    .values(
      accepted.map(([key, { first, occurredAt, ...event }]) => ({
        ...event,
        id: generateId("egr"),
        statusPageId: project.statusPageId,
        projectId: project.id,
        fingerprint: key,
        firstSeenAt: first,
        lastSeenAt: occurredAt,
      }))
    )
    .onConflictDoUpdate({
      target: [errorGroups.projectId, errorGroups.fingerprint],
      set: {
        count: sql`least(${errorGroups.count}::bigint + excluded.count, 2147483647)`,
        firstSeenAt: sql`least(${errorGroups.firstSeenAt}, excluded.first_seen_at)`,
        lastSeenAt: sql`greatest(${errorGroups.lastSeenAt}, excluded.last_seen_at)`,
        level: sql`excluded.level`,
        message: sql`excluded.message`,
        stack: sql`excluded.stack`,
        url: sql`excluded.url`,
        environment: sql`excluded.environment`,
        release: sql`excluded.release`,
        // Resolved problems that come back reopen; ignored ones stay ignored.
        status: sql`case when ${errorGroups.status} = 'resolved' then 'open' else ${errorGroups.status} end`,
      },
    })
    .returning({ id: errorGroups.id, fingerprint: errorGroups.fingerprint });

  const groupIds = new Map(groups.map((g) => [g.fingerprint, g.id]));
  const rows = keyed.flatMap(({ event, key }) => {
    const groupId = groupIds.get(key);
    if (!groupId) return [];
    const { kind: _kind, level: _level, ...details } = event;
    return [{ ...details, id: generateId("eev"), groupId }];
  });
  await db.insert(errorEvents).values(rows);

  const ids = sql.join(
    groups.map((g) => sql`${g.id}`),
    sql`, `
  );
  await db.execute(sql`
    delete from error_events where id in (
      select id from (
        select id, row_number() over (partition by group_id order by occurred_at desc) as position
        from error_events where group_id in (${ids})
      ) ranked where position > ${LIMITS.eventsPerGroup}
    )`);

  return dropped;
}

/** Deletes data past retention, for one project or for all of them. */
export async function pruneMonitoringData(projectId?: string): Promise<void> {
  const db = getDb();
  const cutoff = new Date(Date.now() - LIMITS.retentionDays * 24 * 60 * 60 * 1000);
  await db
    .delete(errorEvents)
    .where(
      and(
        lt(errorEvents.occurredAt, cutoff),
        projectId
          ? sql`${errorEvents.groupId} in (select id from error_groups where project_id = ${projectId})`
          : undefined
      )
    );
  await db
    .delete(errorStats)
    .where(
      and(
        lt(errorStats.hour, cutoff),
        projectId ? eq(errorStats.projectId, projectId) : undefined
      )
    );
  // Stale groups would otherwise fill the per-project cap. Ignored ones are kept.
  await db
    .delete(errorGroups)
    .where(
      and(
        lt(errorGroups.lastSeenAt, cutoff),
        ne(errorGroups.status, "ignored"),
        projectId ? eq(errorGroups.projectId, projectId) : undefined
      )
    );
}
