import { COMPONENT_STATUS_META, type ComponentStatus } from "./status-types.ts";
import type { UptimeDayEntry } from "./uptime.ts";

/** Colour band of a bar or status dot. */
export type StatusLevel = "up" | "degraded" | "down" | "maintenance";

export interface StatusDay {
  /** ISO date, for example "2026-09-21". */
  date: string;
  status: StatusLevel;
  /** Precise status name, for example "Partial Outage". */
  statusLabel: string;
  /** Minutes that count against uptime. */
  downtime: number;
  incidents: { title: string }[];
}

export const STATUS_LEVELS: Record<ComponentStatus, StatusLevel> = {
  operational: "up",
  degraded_performance: "degraded",
  partial_outage: "degraded",
  major_outage: "down",
  under_maintenance: "maintenance",
};

export function toStatusDays(entries: UptimeDayEntry[]): StatusDay[] {
  return entries.map((entry) => ({
    date: entry.day,
    status: STATUS_LEVELS[entry.status],
    statusLabel: COMPONENT_STATUS_META[entry.status].label,
    downtime: entry.downtimeMinutes,
    incidents: entry.incidents.map(({ title }) => ({ title })),
  }));
}

/** Uptime percentage over the given days, computed the same way as uptime.ts. */
export function uptimeOf(days: StatusDay[]): number {
  const total = days.length * 1440;
  if (total === 0) return 100;
  const down = days.reduce((sum, day) => sum + day.downtime, 0);
  return Math.max(0, Math.min(100, ((total - down) / total) * 100));
}

/** Same rounding as `formattedUptime` in uptime.ts. */
export function formatUptime(percentage: number, decimalPlaces: number): string {
  return percentage >= 99.9999
    ? "100"
    : percentage.toFixed(Math.max(0, Math.min(4, decimalPlaces)));
}
