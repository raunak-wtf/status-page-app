/** The issue cap's eviction query. No project imports so node:test can run it. */
import { sql, type SQL } from "drizzle-orm";

export interface EvictionLimits {
  groupsPerProject: number;
  protectedGroups: number;
  protectedPerSource: number;
  recentSlots: number;
}

/**
 * Deletes the groups over the cap, sharing the room between senders (`source`).
 *
 * 1. Protected, up to `protectedGroups`: ignored groups, then repeated groups
 *    first received over a day ago (oldest first, whoever sent them), so a new
 *    flood cannot displace them. Then newer repeated groups, taken from each
 *    source in turn, at most `protectedPerSource` each: `count` comes from the
 *    client, so repetition alone earns no more than that.
 * 2. The `recentSlots` most recently seen of the rest, so a new error is not
 *    deleted as it arrives.
 * 3. Everything else: every source's Nth unprotected group (most recently seen
 *    first) is kept before any source's N+1th. Protected groups do not count, so
 *    a sender with many of them still gets its turns.
 *
 * Someone sending from many addresses can still displace newer and one-off issues.
 * `firstSeenAt` is set by the server, so a sender cannot backdate its way in.
 * Occurrences of evicted groups go with them (cascade).
 */
export function evictionQuery(projectId: string, limits: EvictionLimits): SQL {
  return sql`
    delete from error_groups where id in (
      select id from (
        select *,
          row_number() over (partition by protected order by last_seen_at desc, id) as recency,
          row_number() over (partition by source, protected order by last_seen_at desc, id) as source_rank
        from (
          select *, established and (ignored or old or age_rank <= ${limits.protectedPerSource})
            and row_number() over (
              partition by established
              order by ignored desc, old desc, case when old then 0 else age_rank end, first_seen_at, id
            ) <= ${limits.protectedGroups} as protected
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
      order by protected desc, (recency <= ${limits.recentSlots}) desc, source_rank, last_seen_at desc, id
      offset ${limits.groupsPerProject}
    )`;
}
