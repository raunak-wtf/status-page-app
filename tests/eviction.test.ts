import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { evictionQuery } from "../src/lib/eviction.ts";
import { LIMITS } from "../src/lib/monitoring-core.ts";

// In-process Postgres running the real eviction query.
const pg = new PGlite();
const db = drizzle(pg);

before(async () => {
  // Only the columns the query reads.
  await pg.exec(`create table error_groups (
    id text primary key,
    project_id text not null,
    source text not null,
    status text not null,
    count integer not null,
    first_seen_at timestamptz not null,
    last_seen_at timestamptz not null
  )`);
});
beforeEach(() => pg.exec("truncate error_groups"));
after(() => pg.close());

interface Seed {
  name: string;
  groups: number;
  /** One sender, or a number of senders taking turns. */
  source: string | number;
  ageHours?: number;
  count?: number;
  status?: string;
  project?: string;
}

async function seed({ name, groups, source, ageHours = 0, count = 1, status = "open", project = "p" }: Seed) {
  await pg.query(
    `insert into error_groups
     select $1::text || i, $2::text,
       case when $3::int = 0 then $4::text else $1::text || (i % $3::int) end,
       $5::text, $6::int, seen, seen
     from generate_series(1, $7::int) i,
       lateral (select now() - make_interval(secs => $8::float8 * 3600 - i * 0.001) as seen) t`,
    [
      name,
      project,
      typeof source === "number" ? source : 0,
      String(source),
      status,
      count,
      groups,
      ageHours,
    ]
  );
}

const evict = () => db.execute(evictionQuery("p", LIMITS));

async function kept(name: string): Promise<number> {
  const { rows } = await pg.query<{ n: number }>(
    "select count(*)::int as n from error_groups where id ~ ('^' || $1::text || '[0-9]+$')",
    [name]
  );
  return rows[0].n;
}

const floods: [string, Seed][] = [
  ["one address", { name: "junk", groups: 600, source: "bad", ageHours: 1 }],
  ["200 visitors", { name: "junk", groups: 200, source: 200, ageHours: 1 }],
  ["500 addresses", { name: "junk", groups: 1000, source: 500, ageHours: 1 }],
  ["one address, two days ago", { name: "junk", groups: 500, source: "bad", ageHours: 48 }],
];

for (const [label, flood] of floods) {
  test(`new errors from an established app survive junk from ${label}`, async () => {
    await seed({ name: "old", groups: 300, source: "app", ageHours: 72, count: 5 });
    await seed(flood);
    await seed({ name: "new", groups: 10, source: "app" });
    await evict();
    assert.equal(await kept("new"), 10);
    assert.equal(await kept("old"), 300);
    assert.equal((await kept("junk")) + 310, LIMITS.groupsPerProject);
  });
}

test("a later flood from one address does not displace another sender's new errors", async () => {
  await seed({ name: "old", groups: 300, source: "app", ageHours: 72, count: 5 });
  await seed({ name: "new", groups: 10, source: "app", ageHours: 1 });
  await seed({ name: "junk", groups: 600, source: "bad" });
  await evict();
  assert.equal(await kept("new"), 10);
});

test("old one-off errors survive a flood from one address", async () => {
  await seed({ name: "real", groups: 100, source: "app", ageHours: 72 });
  await seed({ name: "junk", groups: 600, source: "bad" });
  await evict();
  assert.equal(await kept("real"), 100);
  assert.equal(await kept("junk"), 400);
});

test("ignored and old repeated issues survive repeated junk from many addresses", async () => {
  await seed({ name: "ignored", groups: 20, source: "app", ageHours: 72, status: "ignored" });
  await seed({ name: "old", groups: 300, source: "app", ageHours: 72, count: 2 });
  await seed({ name: "junk", groups: 1000, source: 500, count: 1000 });
  await evict();
  assert.equal(await kept("ignored"), 20);
  assert.equal(await kept("old"), 300);
  assert.equal(await kept("junk"), 180);
});

test("repetition protects at most protectedPerSource new issues of one sender", async () => {
  await seed({ name: "loud", groups: 600, source: "bad", ageHours: 1, count: 1000 });
  await seed({ name: "quiet", groups: 450, source: 450 });
  await evict();
  // 100 protected and no turns ahead of 450 senders with one issue each.
  assert.equal(await kept("loud"), LIMITS.protectedPerSource);
  assert.equal(await kept("quiet"), 400);
});

test("deletes nothing at the cap and leaves other projects alone", async () => {
  await seed({ name: "mine", groups: LIMITS.groupsPerProject, source: "app" });
  await seed({ name: "other", groups: 600, source: "app", project: "q" });
  await evict();
  assert.equal(await kept("mine"), LIMITS.groupsPerProject);
  assert.equal(await kept("other"), 600);
});
