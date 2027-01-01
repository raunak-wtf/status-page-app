import { COMPONENT_STATUS_META, type ComponentStatus } from "./status-types";
import { formatDayKey } from "./utils";

export interface UptimeDayEntry {
  day: string; // YYYY-MM-DD
  status: ComponentStatus;
  downtimeMinutes: number;
  incidents: {
    id: string;
    title: string;
    type: string;
    status: string;
    impact: string;
  }[];
}

export interface ComponentUptimeSeries {
  days: UptimeDayEntry[];
  uptimePercentage: number;
  formattedUptime: string;
}

interface IncidentWindow {
  id: string;
  title: string;
  type: string;
  status: string;
  impact: string;
  componentStatus: ComponentStatus;
  startedAt: Date;
  endedAt: Date;
}

/**
 * Compute day-by-day status bars & uptime percentage for a component across [startDate, endDate].
 */
export function buildComponentUptimeSeries(
  incidentWindows: IncidentWindow[],
  endDate: Date,
  numDays: number,
  decimalPlaces: number
): ComponentUptimeSeries {
  const days: UptimeDayEntry[] = [];
  const endUtc = new Date(
    Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), endDate.getUTCDate())
  );

  let totalDowntimeMinutes = 0;
  const totalWindowMinutes = numDays * 24 * 60;

  for (let i = numDays - 1; i >= 0; i--) {
    const dayStart = new Date(endUtc.getTime() - i * 86400_000);
    const dayEnd = new Date(dayStart.getTime() + 86400_000);
    const dayKey = formatDayKey(dayStart);

    let worstStatus: ComponentStatus = "operational";
    let dayDowntimeMinutes = 0;
    const dayIncidents: UptimeDayEntry["incidents"] = [];

    for (const win of incidentWindows) {
      const overlapStart = Math.max(dayStart.getTime(), win.startedAt.getTime());
      const overlapEnd = Math.min(dayEnd.getTime(), win.endedAt.getTime());
      if (overlapEnd > overlapStart) {
        const overlapMinutes = Math.round((overlapEnd - overlapStart) / 60_000);
        if (
          win.componentStatus === "degraded_performance" ||
          win.componentStatus === "partial_outage" ||
          win.componentStatus === "major_outage"
        ) {
          dayDowntimeMinutes += overlapMinutes;
        }
        if (
          COMPONENT_STATUS_META[win.componentStatus].severity >
          COMPONENT_STATUS_META[worstStatus].severity
        ) {
          worstStatus = win.componentStatus;
        }
        if (!dayIncidents.some((d) => d.id === win.id)) {
          dayIncidents.push({
            id: win.id,
            title: win.title,
            type: win.type,
            status: win.status,
            impact: win.impact,
          });
        }
      }
    }

    dayDowntimeMinutes = Math.min(1440, dayDowntimeMinutes);
    totalDowntimeMinutes += dayDowntimeMinutes;

    days.push({
      day: dayKey,
      status: worstStatus,
      downtimeMinutes: dayDowntimeMinutes,
      incidents: dayIncidents,
    });
  }

  const rawPct =
    totalWindowMinutes > 0
      ? Math.max(0, Math.min(100, ((totalWindowMinutes - totalDowntimeMinutes) / totalWindowMinutes) * 100))
      : 100;

  const clampedDecimals = Math.max(0, Math.min(4, decimalPlaces));
  const formattedUptime =
    rawPct >= 99.9999 ? "100" : rawPct.toFixed(clampedDecimals);

  return {
    days,
    uptimePercentage: rawPct,
    formattedUptime,
  };
}
