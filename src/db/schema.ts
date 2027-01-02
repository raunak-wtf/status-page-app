import {
  pgTable,
  text,
  boolean,
  integer,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("admin"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)]
);

export const statusPages = pgTable("status_pages", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  customDomain: text("custom_domain").unique(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  isDefault: boolean("is_default").notNull().default(false),
  isPublished: boolean("is_published").notNull().default(true),
  timezone: text("timezone").notNull().default("UTC"),

  // Contact & legal links
  supportUrl: text("support_url").notNull().default(""),
  supportEmail: text("support_email").notNull().default(""),
  privacyPolicyUrl: text("privacy_policy_url").notNull().default(""),
  termsOfServiceUrl: text("terms_of_service_url").notNull().default(""),

  // Branding & theming
  logoUrl: text("logo_url").notNull().default(""),
  faviconUrl: text("favicon_url").notNull().default(""),
  theme: text("theme").notNull().default("dark"), // dark | light | system
  brandColor: text("brand_color").notNull().default("#10b981"),
  hidePoweredBy: boolean("hide_powered_by").notNull().default(false),

  // Historical data settings
  historyDisplayMode: text("history_display_mode")
    .notNull()
    .default("bars_and_percentage"), // bars_and_percentage | bars_only | none
  uptimeDecimalPlaces: integer("uptime_decimal_places").notNull().default(2),
  historyDays: integer("history_days").notNull().default(90),

  // Customization
  operationalTitle: text("operational_title").notNull().default("We're fully operational"),
  operationalSubtitle: text("operational_subtitle")
    .notNull()
    .default("We're not aware of any issues affecting our systems."),
  customFooterText: text("custom_footer_text").notNull().default(""),
  showReportProblem: boolean("show_report_problem").notNull().default(true),
  showSubscribeButton: boolean("show_subscribe_button").notNull().default(true),
  allowEmailSubscriptions: boolean("allow_email_subscriptions").notNull().default(true),
  allowRssSubscriptions: boolean("allow_rss_subscriptions").notNull().default(true),
  allowWebhookSubscriptions: boolean("allow_webhook_subscriptions").notNull().default(true),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const componentGroups = pgTable(
  "component_groups",
  {
    id: text("id").primaryKey(),
    statusPageId: text("status_page_id")
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    collapsedByDefault: boolean("collapsed_by_default").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("component_groups_page_idx").on(table.statusPageId)]
);

export const components = pgTable(
  "components",
  {
    id: text("id").primaryKey(),
    statusPageId: text("status_page_id")
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
    groupId: text("group_id").references(() => componentGroups.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    status: text("status").notNull().default("operational"), // operational | degraded_performance | partial_outage | major_outage | under_maintenance
    showUptime: boolean("show_uptime").notNull().default(true),
    isVisible: boolean("is_visible").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    startDate: timestamp("start_date", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("components_page_idx").on(table.statusPageId)]
);

export const incidents = pgTable(
  "incidents",
  {
    id: text("id").primaryKey(),
    statusPageId: text("status_page_id")
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
    type: text("type").notNull().default("incident"), // incident | maintenance | notice
    title: text("title").notNull(),
    status: text("status").notNull().default("investigating"),
    // incident: investigating | identified | monitoring | resolved
    // maintenance: scheduled | in_progress | completed
    // notice: active | resolved
    impact: text("impact").notNull().default("minor"), // none | minor | major | critical | maintenance
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    scheduledUntil: timestamp("scheduled_until", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    notifySubscribers: boolean("notify_subscribers").notNull().default(true),
    createdById: text("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("incidents_page_idx").on(table.statusPageId),
    index("incidents_created_idx").on(table.createdAt),
  ]
);

export const incidentUpdates = pgTable(
  "incident_updates",
  {
    id: text("id").primaryKey(),
    incidentId: text("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    message: text("message").notNull(),
    notifySubscribers: boolean("notify_subscribers").notNull().default(true),
    createdById: text("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("incident_updates_incident_idx").on(table.incidentId)]
);

export const incidentComponents = pgTable(
  "incident_components",
  {
    id: text("id").primaryKey(),
    incidentId: text("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    componentId: text("component_id")
      .notNull()
      .references(() => components.id, { onDelete: "cascade" }),
    componentStatus: text("component_status").notNull().default("degraded_performance"),
  },
  (table) => [
    index("incident_components_incident_idx").on(table.incidentId),
    index("incident_components_component_idx").on(table.componentId),
  ]
);

export const incidentTemplates = pgTable(
  "incident_templates",
  {
    id: text("id").primaryKey(),
    statusPageId: text("status_page_id")
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: text("type").notNull().default("incident"), // incident | maintenance | notice
    title: text("title").notNull(),
    status: text("status").notNull().default("investigating"),
    impact: text("impact").notNull().default("minor"),
    message: text("message").notNull(),
    componentIds: jsonb("component_ids").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("incident_templates_page_idx").on(table.statusPageId)]
);

export const subscribers = pgTable(
  "subscribers",
  {
    id: text("id").primaryKey(),
    statusPageId: text("status_page_id")
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
    channel: text("channel").notNull().default("email"), // email | webhook
    endpoint: text("endpoint").notNull(),
    verified: boolean("verified").notNull().default(false),
    verificationToken: text("verification_token"),
    unsubscribeToken: text("unsubscribe_token").notNull().unique(),
    allComponents: boolean("all_components").notNull().default(true),
    componentIds: jsonb("component_ids").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("subscribers_page_idx").on(table.statusPageId),
    uniqueIndex("subscribers_page_channel_endpoint_idx").on(
      table.statusPageId,
      table.channel,
      table.endpoint
    ),
  ]
);

export const problemReports = pgTable(
  "problem_reports",
  {
    id: text("id").primaryKey(),
    statusPageId: text("status_page_id")
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
    reporterEmail: text("reporter_email").notNull().default(""),
    componentId: text("component_id").references(() => components.id, {
      onDelete: "set null",
    }),
    summary: text("summary").notNull(),
    details: text("details").notNull().default(""),
    status: text("status").notNull().default("open"), // open | acknowledged | resolved
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("problem_reports_page_idx").on(table.statusPageId)]
);

export const pageViews = pgTable(
  "page_views",
  {
    id: text("id").primaryKey(),
    statusPageId: text("status_page_id")
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
    day: text("day").notNull(), // YYYY-MM-DD
    views: integer("views").notNull().default(0),
  },
  (table) => [
    uniqueIndex("page_views_page_day_idx").on(table.statusPageId, table.day),
  ]
);

export const monitors = pgTable(
  "monitors",
  {
    id: text("id").primaryKey(),
    statusPageId: text("status_page_id")
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
    componentId: text("component_id").references(() => components.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    url: text("url").notNull(),
    method: text("method").notNull().default("GET"),
    expectedStatus: integer("expected_status").notNull().default(200),
    timeoutMs: integer("timeout_ms").notNull().default(10000),
    isActive: boolean("is_active").notNull().default(true),
    lastStatus: text("last_status").notNull().default("pending"), // pending | up | degraded | down
    lastLatencyMs: integer("last_latency_ms"),
    lastStatusCode: integer("last_status_code"),
    lastError: text("last_error"),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    autoUpdateComponent: boolean("auto_update_component").notNull().default(true),
    autoCreateIncident: boolean("auto_create_incident").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("monitors_page_idx").on(table.statusPageId)]
);

export const monitorChecks = pgTable(
  "monitor_checks",
  {
    id: text("id").primaryKey(),
    monitorId: text("monitor_id")
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    ok: boolean("ok").notNull(),
    statusCode: integer("status_code"),
    latencyMs: integer("latency_ms").notNull(),
    error: text("error"),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("monitor_checks_monitor_idx").on(table.monitorId)]
);

export const pageIntegrations = pgTable(
  "page_integrations",
  {
    id: text("id").primaryKey(),
    statusPageId: text("status_page_id")
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // telegram | slack
    config: text("config").notNull(), // AES-GCM ciphertext, see lib/secret-box.ts
    hint: text("hint").notNull().default(""),
    enabled: boolean("enabled").notNull().default(true),
    lastError: text("last_error"),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("page_integrations_page_provider_idx").on(
      table.statusPageId,
      table.provider
    ),
  ]
);

export const errorProjects = pgTable(
  "error_projects",
  {
    id: text("id").primaryKey(),
    statusPageId: text("status_page_id")
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    componentId: text("component_id").references(() => components.id, {
      onDelete: "set null",
    }),
    keyHash: text("key_hash").notNull(), // SHA-256 of the API key
    keyPrefix: text("key_prefix").notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    rateWindowStart: timestamp("rate_window_start", { withTimezone: true })
      .notNull()
      .defaultNow(),
    rateCount: integer("rate_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("error_projects_key_hash_idx").on(table.keyHash),
    index("error_projects_page_idx").on(table.statusPageId),
  ]
);

export const errorGroups = pgTable(
  "error_groups",
  {
    id: text("id").primaryKey(),
    statusPageId: text("status_page_id")
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => errorProjects.id, { onDelete: "cascade" }),
    fingerprint: text("fingerprint").notNull(),
    source: text("source").notNull().default(""), // hashed sender bucket, see sourceBucket
    kind: text("kind").notNull().default("error"), // error | request
    level: text("level").notNull().default("error"),
    message: text("message").notNull(),
    stack: text("stack").notNull().default(""),
    url: text("url").notNull().default(""),
    method: text("method").notNull().default(""),
    statusCode: integer("status_code"),
    environment: text("environment").notNull().default(""),
    release: text("release").notNull().default(""),
    count: integer("count").notNull().default(0),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    status: text("status").notNull().default("open"), // open | resolved | ignored
    incidentId: text("incident_id").references(() => incidents.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    uniqueIndex("error_groups_project_fingerprint_idx").on(
      table.projectId,
      table.fingerprint
    ),
    index("error_groups_page_seen_idx").on(table.statusPageId, table.lastSeenAt),
    index("error_groups_page_status_seen_idx").on(
      table.statusPageId,
      table.status,
      table.lastSeenAt
    ),
  ]
);

export const errorEvents = pgTable(
  "error_events",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id")
      .notNull()
      .references(() => errorGroups.id, { onDelete: "cascade" }),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    count: integer("count").notNull().default(1),
    message: text("message").notNull(),
    stack: text("stack").notNull().default(""),
    url: text("url").notNull().default(""),
    method: text("method").notNull().default(""),
    statusCode: integer("status_code"),
    environment: text("environment").notNull().default(""),
    release: text("release").notNull().default(""),
  },
  (table) => [
    index("error_events_group_time_idx").on(table.groupId, table.occurredAt),
    index("error_events_time_idx").on(table.occurredAt),
  ]
);

export const errorStats = pgTable(
  "error_stats",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => errorProjects.id, { onDelete: "cascade" }),
    hour: timestamp("hour", { withTimezone: true }).notNull(),
    errors: integer("errors").notNull().default(0),
    failedRequests: integer("failed_requests").notNull().default(0),
    totalRequests: integer("total_requests").notNull().default(0),
  },
  (table) => [
    uniqueIndex("error_stats_project_hour_idx").on(table.projectId, table.hour),
    index("error_stats_hour_idx").on(table.hour),
  ]
);

export const authRateLimits = pgTable("auth_rate_limits", {
  key: text("key").primaryKey(),
  attempts: integer("attempts").notNull().default(0),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
  blockedUntil: timestamp("blocked_until", { withTimezone: true }),
});

export type User = typeof users.$inferSelect;
export type StatusPage = typeof statusPages.$inferSelect;
export type ComponentGroup = typeof componentGroups.$inferSelect;
export type ComponentRecord = typeof components.$inferSelect;
export type Incident = typeof incidents.$inferSelect;
export type IncidentUpdate = typeof incidentUpdates.$inferSelect;
export type IncidentComponent = typeof incidentComponents.$inferSelect;
export type IncidentTemplate = typeof incidentTemplates.$inferSelect;
export type Subscriber = typeof subscribers.$inferSelect;
export type ProblemReport = typeof problemReports.$inferSelect;
export type Monitor = typeof monitors.$inferSelect;
export type PageIntegration = typeof pageIntegrations.$inferSelect;
export type MonitorCheck = typeof monitorChecks.$inferSelect;
export type ErrorProject = typeof errorProjects.$inferSelect;
export type ErrorGroup = typeof errorGroups.$inferSelect;
export type ErrorEvent = typeof errorEvents.$inferSelect;
