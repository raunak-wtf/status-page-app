// Decides which rows an import adds. Used by the API and by the preview dialog.
import type { ImportComponent, ImportItem } from "./types.ts";

export interface ExistingGroup {
  id: string;
  name: string;
  sortOrder: number;
}

export interface ExistingComponent {
  name: string;
  groupId: string | null;
  sortOrder: number;
}

const key = (name: string) => name.trim().toLowerCase();

/** Returns a test for "a component with this name already exists in this group". */
export function duplicateChecker(groups: ExistingGroup[], components: ExistingComponent[]) {
  const groupNames = new Map(groups.map((g) => [g.id, key(g.name)]));
  const taken = new Set(
    components.map((c) =>
      JSON.stringify([c.groupId ? (groupNames.get(c.groupId) ?? "") : "", key(c.name)])
    )
  );
  return (groupName: string, name: string) =>
    taken.has(JSON.stringify([key(groupName), key(name)]));
}

export interface ImportPlan {
  groups: { id: string; name: string; description: string; sortOrder: number }[];
  components: {
    id: string;
    groupId: string | null;
    name: string;
    description: string;
    sortOrder: number;
  }[];
  skipped: number;
}

const nextOrder = (rows: { sortOrder: number }[]) =>
  rows.reduce((max, row) => Math.max(max, row.sortOrder + 1), 0);

export function planImport(
  items: ImportItem[],
  selectedIds: string[],
  existingGroups: ExistingGroup[],
  existingComponents: ExistingComponent[],
  newId: (prefix: "grp" | "cmp") => string
): ImportPlan {
  const selected = new Set(selectedIds);
  const exists = duplicateChecker(existingGroups, existingComponents);
  const added = new Set<string>();
  const groupIds = new Map<string, string>();
  for (const g of existingGroups) {
    if (!groupIds.has(key(g.name))) groupIds.set(key(g.name), g.id);
  }

  const plan: ImportPlan = { groups: [], components: [], skipped: 0 };
  let groupOrder = nextOrder(existingGroups);
  let componentOrder = nextOrder(existingComponents);

  function add(component: ImportComponent, group: Extract<ImportItem, { type: "group" }> | null) {
    if (!selected.has(component.sourceId)) return;
    const groupName = group?.name ?? "";
    const identity = JSON.stringify([key(groupName), key(component.name)]);
    if (exists(groupName, component.name) || added.has(identity)) {
      plan.skipped++;
      return;
    }
    added.add(identity);

    let groupId: string | null = null;
    if (group) {
      groupId = groupIds.get(key(group.name)) ?? null;
      if (!groupId) {
        groupId = newId("grp");
        groupIds.set(key(group.name), groupId);
        plan.groups.push({
          id: groupId,
          name: group.name,
          description: group.description,
          sortOrder: groupOrder++,
        });
      }
    }
    plan.components.push({
      id: newId("cmp"),
      groupId,
      name: component.name,
      description: component.description,
      sortOrder: componentOrder++,
    });
  }

  for (const item of items) {
    if (item.type === "group") item.components.forEach((c) => add(c, item));
    else add(item, null);
  }
  return plan;
}
