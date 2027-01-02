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

/**
 * Over the group cap, shares the room fairly between senders (`source`), so a
 * flood from one address mostly displaces its own groups.
 *
 * 1. Protected, up to `protectedGroups`: ignored groups, then repeated groups
 *    first received over a day ago (oldest first, whoever sent them), so a new
 *    flood cannot displace them. Then newer repeated groups, taken from each
 *    source in turn, at most `protectedPerSource` each: `count` comes from the
 *    client, so repetition alone earns no more than that.
 * 2. Everything else: every source's Nth group (protected ones count first, then
 *    the most recently seen) is kept before any source's N+1th.
 *
 * Someone sending from many addresses can still displace newer and one-off issues.
 * `firstSeenAt` is set by the server, so a sender cannot backdate its way in.
 * Occurrences of evicted groups go with them (cascade).
 */
export async function evictGroups(projectId: string): Promise<void> {
  await getDb().execute(sql`
    delete from error_groups where id in (
      select id from (
        select *, row_number() over (
          partition by source order by protected desc, last_seen_at desc, id
        ) as source_rank
        from (
          select *, established and (ignored or old or age_rank <= ${LIMITS.protectedPerSource})
            and row_number() over (
              partition by established
              order by ignored desc, old desc, case when old then 0 else age_rank end, first_seen_at, id
            ) <= ${LIMITS.protectedGroups} as protected
          from (
            select id, source, first_seen_at, last_seen_at,
              status = 'ignored' as ignored,
              (status = 'ignored' or count > 1) as established,
              (status = 'ignored' or count > 1) and first_seen_at < now() - interval '24 hours' as old,
              row_number() over (
                partition by source, (status = 'ignored' or count > 1)
                order by (status = 'ignored') desc, first_seen_at, id
              ) as age_rank
            from error_groups where project_id = ${projectId}
          ) aged
        ) marked
      ) ranked
      order by protected desc, source_rank, last_seen_at desc, id
      offset ${LIMITS.groupsPerProject}
    )`);
}

/** Stores a batch. */
export async function ingestEvents(
  project: { id: string; statusPageId: string },
  events: NormalizedEvent[],
  totalRequests: number,
  source: string
): Promise<void> {
  const db = getDb();
  await recordStats(project.id, events, totalRequests);
  if (events.length === 0) return;

  const keyed = await Promise.all(
    events.map(async (event) => ({ event, key: await fingerprint(event) }))
  );
  // One row per fingerprint: an upsert cannot touch the same row twice.
  const batch = new Map<string, NormalizedEvent>();
  for (const { event, key } of keyed) {
    const seen = batch.get(key);
    if (!seen) {
      batch.set(key, event);
      continue;
    }
    const latest = event.occurredAt >= seen.occurredAt ? event : seen;
    batch.set(key, { ...latest, count: seen.count + event.count });
  }

  const groups = await db
    .insert(errorGroups)
    .values(
      // First and last seen default to the server's receipt time, which eviction relies on.
      Array.from(batch, ([key, { occurredAt: _occurredAt, ...event }]) => ({
        ...event,
        id: generateId("egr"),
        statusPageId: project.statusPageId,
        projectId: project.id,
        fingerprint: key,
        source, // not updated on conflict: a group stays with its first sender
      }))
    )
    .onConflictDoUpdate({
      target: [errorGroups.projectId, errorGroups.fingerprint],
      set: {
        count: sql`least(${errorGroups.count}::bigint + excluded.count, 2147483647)`,
        lastSeenAt: sql`now()`,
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
  const rows = keyed.map(({ event, key }) => {
    const { kind: _kind, level: _level, ...details } = event;
    return { ...details, id: generateId("eev"), groupId: groupIds.get(key)! };
  });
  try {
    await db.insert(errorEvents).values(rows);
  } catch (err) {
    // A concurrent request may have evicted a group since the upsert.
    const alive = new Set(
      (
        await db
          .select({ id: errorGroups.id })
          .from(errorGroups)
          .where(inArray(errorGroups.id, groups.map((g) => g.id)))
      ).map((g) => g.id)
    );
    if (alive.size === groups.length) throw err;
    const remaining = rows.filter((row) => alive.has(row.groupId));
    if (remaining.length) await db.insert(errorEvents).values(remaining);
  }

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

  await evictGroups(project.id);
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
