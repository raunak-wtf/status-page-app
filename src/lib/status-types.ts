export type ComponentStatus =
  | "operational"
  | "degraded_performance"
  | "partial_outage"
  | "major_outage"
  | "under_maintenance";

export type IncidentType = "incident" | "maintenance" | "notice";

export type IncidentImpact = "none" | "minor" | "major" | "critical" | "maintenance";

export const COMPONENT_STATUS_META: Record<
  ComponentStatus,
  {
    label: string;
    shortLabel: string;
    color: string;
    barClass: string;
    textClass: string;
    bgClass: string;
    severity: number;
  }
> = {
  operational: {
    label: "Operational",
    shortLabel: "Operational",
    color: "#10b981",
    barClass: "bg-emerald-500",
    textClass: "text-emerald-500",
    bgClass: "bg-emerald-500/15",
    severity: 0,
  },
  under_maintenance: {
    label: "Under Maintenance",
    shortLabel: "Maintenance",
    color: "#3b82f6",
    barClass: "bg-blue-500",
    textClass: "text-blue-500",
    bgClass: "bg-blue-500/15",
    severity: 1,
  },
  degraded_performance: {
    label: "Degraded Performance",
    shortLabel: "Degraded",
    color: "#eab308",
    barClass: "bg-yellow-500",
    textClass: "text-yellow-500",
    bgClass: "bg-yellow-500/15",
    severity: 2,
  },
  partial_outage: {
    label: "Partial Outage",
    shortLabel: "Partial Outage",
    color: "#f97316",
    barClass: "bg-orange-500",
    textClass: "text-orange-500",
    bgClass: "bg-orange-500/15",
    severity: 3,
  },
  major_outage: {
    label: "Major Outage",
    shortLabel: "Major Outage",
    color: "#ef4444",
    barClass: "bg-red-500",
    textClass: "text-red-500",
    bgClass: "bg-red-500/15",
    severity: 4,
  },
};

export const INCIDENT_STATUS_OPTIONS: Record<IncidentType, { value: string; label: string }[]> = {
  incident: [
    { value: "investigating", label: "Investigating" },
    { value: "identified", label: "Identified" },
    { value: "monitoring", label: "Monitoring" },
    { value: "resolved", label: "Resolved" },
  ],
  maintenance: [
    { value: "scheduled", label: "Scheduled" },
    { value: "in_progress", label: "In Progress" },
    { value: "completed", label: "Completed" },
  ],
  notice: [
    { value: "active", label: "Active" },
    { value: "resolved", label: "Resolved" },
  ],
};

export const IMPACT_META: Record<
  IncidentImpact,
  { label: string; badgeClass: string }
> = {
  none: { label: "None", badgeClass: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30" },
  minor: { label: "Minor", badgeClass: "bg-yellow-500/15 text-yellow-500 border-yellow-500/30" },
  major: { label: "Major", badgeClass: "bg-orange-500/15 text-orange-500 border-orange-500/30" },
  critical: { label: "Critical", badgeClass: "bg-red-500/15 text-red-500 border-red-500/30" },
  maintenance: { label: "Maintenance", badgeClass: "bg-blue-500/15 text-blue-500 border-blue-500/30" },
};

export function isIncidentActive(status: string): boolean {
  return status !== "resolved" && status !== "completed";
}

export function computeOverallStatus(
  componentStatuses: ComponentStatus[],
  hasActiveMaintenance: boolean
): {
  status: ComponentStatus;
  title: string;
  subtitle: string;
} {
  if (componentStatuses.some((s) => s === "major_outage")) {
    return {
      status: "major_outage",
      title: "Major system outage",
      subtitle: "Some of our systems are currently experiencing a major outage.",
    };
  }
  if (componentStatuses.some((s) => s === "partial_outage")) {
    return {
      status: "partial_outage",
      title: "Partial system outage",
      subtitle: "Some of our systems are experiencing a partial outage.",
    };
  }
  if (componentStatuses.some((s) => s === "degraded_performance")) {
    return {
      status: "degraded_performance",
      title: "Degraded performance",
      subtitle: "Some of our systems are experiencing degraded performance.",
    };
  }
  if (
    hasActiveMaintenance ||
    componentStatuses.some((s) => s === "under_maintenance")
  ) {
    return {
      status: "under_maintenance",
      title: "Scheduled maintenance in progress",
      subtitle: "We are currently performing scheduled maintenance on our systems.",
    };
  }
  return {
    status: "operational",
    title: "We're fully operational",
    subtitle: "We're not aware of any issues affecting our systems.",
  };
}
