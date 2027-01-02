import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { formatUptime, toStatusDays, uptimeOf } from "../src/lib/status-bar-days.ts";
import type { ComponentStatus } from "../src/lib/status-types.ts";

// uptime.ts uses extensionless imports, which Node does not resolve by itself.
registerHooks({
  resolve(specifier, context, nextResolve) {
    const local = specifier.startsWith("./") && !specifier.endsWith(".ts");
    const fromSource = context.parentURL?.includes("/src/lib/");
    return nextResolve(local && fromSource ? `${specifier}.ts` : specifier, context);
  },
});
const { buildComponentUptimeSeries } = await import("../src/lib/uptime.ts");

const END = new Date("2026-03-31T12:00:00Z");

function incident(id: string, componentStatus: ComponentStatus, start: string, minutes: number) {
  const startedAt = new Date(start);
  return {
    id,
    title: `Incident ${id}`,
    type: "incident",
    status: "resolved",
    impact: "minor",
    componentStatus,
    startedAt,
    endedAt: new Date(startedAt.getTime() + minutes * 60_000),
  };
}

const windows = [
  incident("a", "degraded_performance", "2026-03-01T00:00:00Z", 95),
  incident("b", "partial_outage", "2026-03-10T23:00:00Z", 180),
  incident("c", "major_outage", "2026-03-20T06:00:00Z", 47),
  incident("d", "under_maintenance", "2026-03-25T01:00:00Z", 600),
];

test("maps statuses to colour levels and keeps precise labels", () => {
  const days = toStatusDays(buildComponentUptimeSeries(windows, END, 90, 2).days);
  const on = (date: string) => days.find((day) => day.date === date)!;

  assert.equal(on("2026-03-02").status, "up");
  assert.equal(on("2026-03-01").status, "degraded");
  assert.equal(on("2026-03-01").statusLabel, "Degraded Performance");
  assert.equal(on("2026-03-10").status, "degraded");
  assert.equal(on("2026-03-10").statusLabel, "Partial Outage");
  assert.equal(on("2026-03-20").status, "down");
  assert.equal(on("2026-03-25").status, "maintenance");
  assert.equal(on("2026-03-25").downtime, 0);
  assert.deepEqual(on("2026-03-20").incidents, [{ title: "Incident c" }]);
});

test("percentage equals the server figure for every decimal setting", () => {
  for (const numDays of [30, 60, 90]) {
    for (let decimals = 0; decimals <= 4; decimals++) {
      const series = buildComponentUptimeSeries(windows, END, numDays, decimals);
      const percentage = uptimeOf(toStatusDays(series.days));
      assert.equal(percentage, series.uptimePercentage);
      assert.equal(formatUptime(percentage, decimals), series.formattedUptime);
    }
  }
});

test("a degraded day counts against uptime", () => {
  const series = buildComponentUptimeSeries(windows.slice(0, 1), END, 90, 3);
  assert.equal(formatUptime(uptimeOf(toStatusDays(series.days)), 3), "99.927");
});

test("full uptime is shown without decimals", () => {
  assert.equal(formatUptime(uptimeOf(toStatusDays(buildComponentUptimeSeries([], END, 90, 2).days)), 2), "100");
});
