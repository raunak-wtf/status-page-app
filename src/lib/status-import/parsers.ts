// Pure parsers for the JSON each status page platform publishes.
import { isPublicUrl } from "./safe-fetch.ts";
import { LIMITS, type Branding, type ImportComponent, type ImportItem } from "./types.ts";

export interface Parsed extends Partial<Branding> {
  pageName?: string;
  items: ImportItem[];
}

type Json = Record<string, any>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : []);

export const clean = (value: unknown, max: number): string =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max).trim() : "";

/** Absolute public http(s) URL within the column limit, or "". */
export function cleanUrl(value: unknown, base?: string, max = 2000): string {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const href = new URL(value.trim(), base).href;
    return href.length <= max && isPublicUrl(href) ? href : "";
  } catch {
    return "";
  }
}

function component(id: unknown, name: unknown, description?: unknown): ImportComponent | null {
  const trimmed = clean(name, LIMITS.componentName);
  if (!trimmed || (typeof id !== "string" && typeof id !== "number")) return null;
  return {
    sourceId: String(id),
    name: trimmed,
    description: clean(description, LIMITS.description),
  };
}

function group(
  id: unknown,
  name: unknown,
  description: unknown,
  components: (ImportComponent | null)[]
): ImportItem[] {
  const kept = components.filter((c) => c !== null);
  const trimmed = clean(name, LIMITS.groupName);
  // A group without a name has no meaning here, so its components move to the top level.
  if (!trimmed) return kept.map((c) => ({ type: "component", ...c }));
  if (kept.length === 0) return [];
  return [
    {
      type: "group",
      sourceId: String(id),
      name: trimmed,
      description: clean(description, LIMITS.description),
      components: kept,
    },
  ];
}

const single = (c: ImportComponent | null): ImportItem[] =>
  c ? [{ type: "component", ...c }] : [];

/** Response of {origin}/proxy/{host}. */
export function parseIncidentIo(json: unknown): Parsed | null {
  const summary = isObject(json) ? json.summary : null;
  if (!isObject(summary) || !Array.isArray(summary.structure?.items)) return null;

  const items = list(summary.structure.items).flatMap((item) => {
    const c = item.component;
    if (isObject(c)) {
      return c.hidden ? [] : single(component(c.component_id, c.name, c.description));
    }
    const g = item.group;
    if (!isObject(g) || g.hidden) return [];
    return group(
      g.id,
      g.name,
      g.description,
      list(g.components)
        .filter((child) => !child.hidden)
        .map((child) => component(child.component_id, child.name, child.description))
    );
  });

  return {
    pageName: clean(summary.name, 120),
    logoUrl: cleanUrl(summary.logo_url ?? summary.lightmode_logo_url),
    darkLogoUrl: cleanUrl(summary.darkmode_logo_url),
    faviconUrl: cleanUrl(summary.favicon_url),
    termsUrl: cleanUrl(summary.terms_of_service_url, undefined, 300),
    privacyUrl: cleanUrl(summary.privacy_policy_url, undefined, 300),
    items,
  };
}

/** Response of {origin}/api/v2/components.json. */
export function parseStatuspage(json: unknown): Parsed | null {
  if (!isObject(json) || !isObject(json.page) || !Array.isArray(json.components)) return null;
  const all = list(json.components);
  // incident.io mimics this API without the group fields.
  if (!all.every((c) => typeof c.group === "boolean")) return null;

  all.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const groupIds = new Set(all.filter((c) => c.group).map((c) => c.id));
  const items = all.flatMap((entry) => {
    if (entry.group) {
      return group(
        entry.id,
        entry.name,
        entry.description,
        all
          .filter((c) => !c.group && c.group_id === entry.id)
          .map((c) => component(c.id, c.name, c.description))
      );
    }
    return groupIds.has(entry.group_id)
      ? []
      : single(component(entry.id, entry.name, entry.description));
  });

  return { pageName: clean(json.page.name, 120), items };
}

/** Response of {origin}/v2/components.json. */
export function parseInstatus(json: unknown): Parsed | null {
  if (!isObject(json) || !Array.isArray(json.components)) return null;
  const all = list(json.components);
  if (!all.every((c) => typeof c.id === "string" && typeof c.name === "string")) return null;

  // A parent group is also listed as a component of its own.
  const parentIds = new Set(all.flatMap((c) => (isObject(c.group) ? [c.group.id] : [])));
  const emitted = new Set<string>();
  const items = all.flatMap((entry) => {
    const parent = entry.group;
    if (!isObject(parent)) {
      return parentIds.has(entry.id)
        ? []
        : single(component(entry.id, entry.name, entry.description));
    }
    if (emitted.has(parent.id)) return [];
    emitted.add(parent.id);
    return group(
      parent.id,
      parent.name,
      parent.description,
      all
        .filter((c) => c.group?.id === parent.id)
        .map((c) => component(c.id, c.name, c.description))
    );
  });

  return { items };
}

/** Response of {origin}/index.json (JSON:API). */
export function parseBetterStack(json: unknown): Parsed | null {
  const data = isObject(json) ? json.data : null;
  if (!isObject(data) || data.type !== "status_page" || !isObject(data.attributes)) return null;

  const included = list((json as Json).included);
  const byPosition = (type: string) =>
    included
      .filter((entry) => entry.type === type && isObject(entry.attributes))
      .sort((a, b) => (a.attributes.position ?? 0) - (b.attributes.position ?? 0));
  const resources = byPosition("status_page_resource");
  const toComponent = (r: Json) =>
    component(r.id, r.attributes.public_name, r.attributes.explanation);
  const sections = byPosition("status_page_section");
  const sectionIds = new Set(sections.map((s) => String(s.id)));

  const items = [
    ...resources
      .filter((r) => !sectionIds.has(String(r.attributes.status_page_section_id)))
      .flatMap((r) => single(toComponent(r))),
    ...sections.flatMap((section) =>
      group(
        section.id,
        section.attributes.name,
        "",
        resources
          .filter((r) => String(r.attributes.status_page_section_id) === String(section.id))
          .map(toComponent)
      )
    ),
  ];

  return {
    pageName: clean(data.attributes.company_name, 120),
    logoUrl: cleanUrl(data.attributes.logo_url),
    items,
  };
}

/** Applies the component and group limits, keeping source order. */
export function limitItems(items: ImportItem[]): { items: ImportItem[]; truncated: boolean } {
  let components = 0;
  let groups = 0;
  let truncated = false;
  const result: ImportItem[] = [];
  for (const item of items) {
    const room = LIMITS.components - components;
    const size = item.type === "group" ? item.components.length : 1;
    if (room <= 0 || (item.type === "group" && groups >= LIMITS.groups)) {
      truncated = true;
      continue;
    }
    if (item.type === "group") {
      groups++;
      if (size > room) truncated = true;
      result.push({ ...item, components: item.components.slice(0, room) });
    } else {
      result.push(item);
    }
    components += Math.min(size, room);
  }
  return { items: result, truncated };
}
